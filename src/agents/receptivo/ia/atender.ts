/**
 * Amanda IA: monta a conversa (os dois lados), a memória do atendimento e o prompt; o modelo responde usando as ferramentas.
 * Devolve o texto a enviar e o que fazer depois (transferir, encerrar). Quem envia é o agent.ts.
 */
import type { Comprovante } from '../../../lib/comprovante.js';
import type { PedidoLido } from '../../../lib/pedidoMedico.js';
import { env } from '../../../lib/env.js';
import { feriadoEm, proximosFeriados } from '../../../lib/feriados.js';
import { describe, ehReacao, textoRoteiro, type AtendimentoAnterior, type InovstarMessage } from '../../../integrations/inovstar.js';
import type { Fonte } from '../script/catalog.js';
import { unidadesDaClinica } from '../script/clinilinkFonte.js';
import { pensar, somarUso, type Msg, type Resposta } from './cerebro.js';
import { evt } from '../../../lib/log.js';
import { DESPEDIDA, memoriaNova, type Contexto, type MemoriaIA } from './ferramentas.js';
import { promptAmanda, type Unidades } from './prompt.js';

/** Agora está no horário comercial da clínica (Belém)? */
export function noHorarioComercial(agora = new Date()): boolean {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: env.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(agora).map((x) => [x.type, x.value]));
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(String(p.weekday));
  const hm = `${String(Number(p.hour) % 24).padStart(2, '0')}:${p.minute}`;
  // REGRA DA CLÍNICA (20/11/2026): feriado nacional a equipe não trabalha: a Amanda segue o caminho de FORA do horário comercial
  // (pergunta o pagamento, agenda e manda a confirmação ao paciente, sem passar para a equipe)
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: env.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
  if (feriadoEm(ymd)) return false;
  return env.comercialDias.includes(dia) && hm >= env.comercialInicio && hm < env.comercialFim;
}

export type Atendimento = {
  notas: string[]; // notas internas para gravar no atendimento (horário comercial: a confirmação)
  texto: string;
  handoff?: { motivo: string; urgente?: boolean };
  encerrar: boolean;
  agendou: boolean;
  mem: MemoriaIA;
  resposta: Resposta;
};

let unidadesCache: { em: number; v: Unidades } | undefined;
async function unidades(): Promise<Unidades> {
  if (unidadesCache && Date.now() - unidadesCache.em < 3600_000) return unidadesCache.v;
  const v = env.clinilinkKey ? await unidadesDaClinica().catch(() => []) : [{ nome: 'Guamá' }, { nome: 'Telégrafo' }];
  if (v.length) unidadesCache = { em: Date.now(), v };
  return v;
}

/**
 * NOTA INTERNA escrita por alguém da EQUIPE (assinada "*_Nome:_*"): a Amanda lê como orientação (pedido do usuário em 30/11/2026).
 * As notas da própria Amanda/sistema (confirmação pronta 📋, avisos de passagem) não têm assinatura de atendente e ficam de fora.
 */
function notaDaEquipe(m: InovstarMessage): string | null {
  if (!(m.isWhisper || m.status === 'whisper') || m.direction !== 'out') return null;
  const t = String(m.text ?? '').trim();
  const ass = t.match(/^\*_?([^*:_\n]{2,40}):_?\*\s*/);
  if (!ass || /amanda/i.test(ass[1])) return null;
  const corpo = t.slice(ass[0].length).trim();
  return corpo ? `[NOTA INTERNA da equipe (${ass[1].trim()}) — o paciente NÃO vê: ${corpo.slice(0, 600)}]` : null;
}

/** A conversa como o modelo lê: paciente = user; Amanda e equipe = assistant (a equipe marcada). Últimas 12 h, até 40 mensagens. */
export function conversaParaModelo(history: InovstarMessage[], titulos: string[], desde = Date.now() - 12 * 3600_000): Msg[] {
  const out: Msg[] = [];
  const recentes = history.filter((m) => +new Date(m.createdAt) > desde && !/Vou chamar alguém da nossa equipe pra continuar o seu atendimento/.test(m.text ?? '') && m.type !== 'system' && (notaDaEquipe(m) || (m.status !== 'whisper' && !m.isWhisper)) && !ehReacao(m)).slice(-40);
  for (const m of recentes) {
    let txt: string | null;
    const nota = notaDaEquipe(m);
    if (nota) txt = nota;
    else if (m.direction === 'in') {
      txt = textoRoteiro(m);
      if (txt) txt = txt.replace(/\[\[midia:(image|document):[^\]]+\]\]/g, (_x, tipo) => (tipo === 'image' ? '[o paciente enviou uma imagem]' : '[o paciente enviou um arquivo (PDF ou documento)]'));
      else txt = describe(m);
    } else {
      txt = describe(m);
      if (txt) {
        const daAmanda = titulos.some((t) => txt!.includes(t));
        // tira só a ASSINATURA ("*Amanda:*", "*_Karla:_*"); "*Guamá*" no começo da lista de horários é a unidade e fica (15/12/2026)
        txt = txt.replace(/^\*_?[^*\n]{1,60}:_?\*\s*/, '');
        if (!daAmanda) txt = `[mensagem da equipe/automação da clínica] ${txt}`;
      }
    }
    if (!txt?.trim()) continue;
    const role: Msg['role'] = m.direction === 'in' ? 'user' : 'assistant';
    const prev = out[out.length - 1];
    if (prev && prev.role === role) prev.content += `\n${txt}`;
    else out.push({ role, content: txt });
  }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}

/** Transcrição curta dos atendimentos anteriores (o mais antigo primeiro, até 2, até 24 falas cada), para a Amanda continuar de onde parou. */
export function transcricaoAnterior(ants: AtendimentoAnterior[], titulos: string[]): string {
  const quando = (iso?: string) => (iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: env.timezone, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
  const blocos = ants.slice(0, 2).reverse().map((a) => {
    const falas = conversaParaModelo(a.messages, titulos, 0).map((m) => `${m.role === 'user' ? 'Paciente' : 'Clínica'}: ${m.content.replace(/\n{2,}/g, '\n').slice(0, 700)}`);
    if (!falas.length) return '';
    const fim = a.fechado ? `, finalizado ${quando(a.fechado)}` : '';
    return `[Atendimento${a.protocolo ? ` ${a.protocolo}` : ''} de ${quando(a.criado)}${fim}]\n${falas.slice(-24).join('\n')}`;
  }).filter(Boolean);
  const t = blocos.join('\n\n');
  return t.length > 7000 ? t.slice(t.length - 7000) : t;
}

/** Acabamento do texto do modelo: valores em negrito (WhatsApp), sem markdown de outros apps, sem linhas em branco demais. */
export function acabamento(t: string): string {
  return t.trim()
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*') // **x** -> *x*
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(?<![*\d.,])(R\$ ?\d{1,3}(?:\.\d{3})*,\d{2})(?![*\d])/g, '*$1*')
    .replace(/\n{3,}/g, '\n\n');
}

/** Palavras que podem vir com maiúscula logo depois do nome do médico e não são sobrenome ("Dra. Camila Atende no Guamá"). */
const DEPOIS_DO_NOME = new Set('atende atendem faz fazem no na nos nas em e ou tambem esta tem que para pra pelo pela com hoje amanha segunda terca quarta quinta sexta sabado domingo de da do as os a o tudo ok sim nao pode'.split(' '));
/** O paciente pediu orçamento (regra da clínica: vai para o atendimento principal). Pergunta de preço de UM serviço não conta. */
const PEDIU_ORCAMENTO = /\borcament\w*|\borcar\b|quanto (fica|ficam|sai|saem|da|dao|custa|custam) (esses|estes|os|todos os|meus) exames|valor(es)? (dos|desses|destes|de todos os) exames/;
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * TRAVA DE VERACIDADE: todo médico (Dr./Dra. Nome) e todo valor em R$ da resposta tem de ter vindo do Clinilink (ferramentas desta resposta
 * ou memória do atendimento). Nome citado pelo próprio paciente também vale (ela pode dizer "não achei a Dra. X").
 * Caso real: depois de a ferramenta devolver Camila, Jean e Emanuelly a R$ 90,00, ela escreveu "Dra. Ana Carolina", "Dr. Bruno" e R$ 120,00.
 */
export function inventados(texto: string, fontes: string[], doPaciente: string): string[] {
  const base = semAcento(fontes.join(' \n '));
  const pac = semAcento(doPaciente);
  const ruins: string[] = [];
  const tem = (alvo: string, txt: string) => new RegExp('(^|[^a-z])' + alvo + '([^a-z]|$)').test(txt);
  for (const m of texto.matchAll(/\b(?:Dra?\.?|Doutora?)[ \t]+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõçü]+)(?:[ \t]+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõçü]+))?/g)) {
    const n1 = semAcento(m[1]); const n2 = m[2] && !DEPOIS_DO_NOME.has(semAcento(m[2])) ? semAcento(m[2]) : '';
    // nome composto ("Ana Carolina"): os dois nomes juntos têm de existir ("Ana Clara" não autoriza "Ana Carolina")
    const ok = n2 ? tem(n1 + ' ' + n2, base) || tem(n1 + ' ' + n2, pac) : tem(n1, base) || tem(n1, pac);
    if (!ok) ruins.push(m[0]);
  }
  for (const m of texto.matchAll(/R\$\s?(\d{1,3}(?:\.\d{3})*,\d{2})/g)) {
    const v = m[1];
    const num = Number(v.replace(/\./g, '').replace(',', '.'));
    const comoTexto = new RegExp('r\\$\\s?' + v.replace(/\./g, '\\.'));
    const comoNumero = new RegExp('[:\\[,]\\s*' + String(num).replace('.', '\\.') + '(?![\\d.])');
    if (num > 0 && !comoTexto.test(base) && !comoNumero.test(base)) ruins.push(m[0]);
  }
  // horários: "a partir das 8h30", "às 14h" -> a hora tem de estar num horário que o Clinilink devolveu (ou no horário de funcionamento da clínica)
  const horaNaBase = (h: number, mi: string) => {
    const hh = String(h).padStart(2, '0');
    return base.includes(hh + ':' + mi) || base.includes('"' + h + 'h' + (mi === '00' ? '' : mi) + '"') || tem(h + 'h' + (mi === '00' ? '' : mi), base);
  };
  for (const m of texto.matchAll(/\b(\d{1,2})h(\d{2})?\b/g)) {
    const h = Number(m[1]); const mi = m[2] ?? '00';
    if (h > 23) continue;
    if (!horaNaBase(h, mi) && !tem(m[0].toLowerCase(), pac)) ruins.push(m[0]);
  }
  // datas: "12 de novembro" -> o dia tem de estar num horário oferecido (ou ter sido dito pelo paciente)
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  for (const m of semAcento(texto).matchAll(/\b(\d{1,2}) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/g)) {
    const mes = String(MESES.indexOf(m[2]) + 1).padStart(2, '0'); const dia = m[1].padStart(2, '0');
    if (!base.includes('-' + mes + '-' + dia) && !base.includes(m[0]) && !pac.includes(m[0]) && !tem(dia + '/' + mes, pac)) ruins.push(m[0]);
  }
  // unidade: "unidade X" / "no X" com nome que não é unidade da clínica
  for (const m of texto.matchAll(/\bunidades?\s+(?:do |da |de )?\*?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõçü]+)/g)) {
    if (!tem(semAcento(m[1]), base)) ruins.push(m[0]);
  }
  // médico citado sem título: "com a Camila", "com o Jean"
  for (const m of texto.matchAll(/\bcom (?:a|o) ([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõçü]+)/g)) {
    const n = semAcento(m[1]);
    if (/^(dra?|doutora?|clinex|equipe|unidade)$/.test(n)) continue;
    if (!tem(n, base) && !tem(n, pac)) ruins.push(m[0]);
  }
  return [...new Set(ruins)];
}

export async function atenderComIA(p: {
  history: InovstarMessage[];
  titulos: string[];
  telefone: string;
  nomeContato: string;
  fonte: Fonte;
  memoria: MemoriaIA | null;
  lerComprovante?: () => Promise<Comprovante | null>;
  lerPedidos?: () => Promise<(PedidoLido | null)[]>;
  agora?: Date;
  /** a conversa veio de anúncio (conferido uma vez por atendimento pelo agent.ts; fica na memória) */
  anuncio?: { titulo: string; texto?: string } | null;
  /** atendimentos anteriores do mesmo número (lidos uma vez por atendimento; fica na memória) */
  buscarAnteriores?: () => Promise<AtendimentoAnterior[]>;
}): Promise<Atendimento | null> {
  const agora = p.agora ?? new Date();
  const conversa = conversaParaModelo(p.history, p.titulos);
  while (conversa.length && conversa[conversa.length - 1].role === 'assistant') conversa.pop(); // a mensagem nova chegou antes da última resposta
  if (!conversa.length) return null;
  const mem = p.memoria?.v === 1 ? p.memoria : memoriaNova();
  if (p.anuncio !== undefined && !mem.anuncioVisto) { mem.anuncioVisto = true; if (p.anuncio?.titulo) mem.anuncio = p.anuncio; }
  // o paciente voltou depois de um atendimento finalizado (caso real 15/12/2026): a Amanda lê o anterior e continua de onde parou
  if (p.buscarAnteriores && !mem.anteriorVisto) {
    mem.anteriorVisto = true;
    try { const t = transcricaoAnterior(await p.buscarAnteriores(), p.titulos); if (t) mem.anterior = t; }
    catch (e) { console.error('[ia] atendimentos anteriores do número falharam:', (e as Error).message); }
  }
  const primeiraResposta = !p.history.some((m) => m.direction === 'out' && p.titulos.some((t) => m.text?.includes(t)));
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: env.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
  const listaUnidades = await unidades();
  const telWa = p.telefone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  const modoComercial = noHorarioComercial(agora);
  const system = promptAmanda({ modoComercial, agora, nomeContato: p.nomeContato, telefone: telWa.length === 11 ? `(${telWa.slice(0, 2)}) ${telWa.slice(2, 7)}-${telWa.slice(7)}` : telWa, primeiraResposta, mem, unidades: listaUnidades, hoje });
  const c: Contexto = { modoComercial, fonte: p.fonte, mem, telefone: p.telefone, agora, lerComprovante: p.lerComprovante, lerPedidos: p.lerPedidos, ultimaDoPaciente: semAcento(conversa.filter((m) => m.role === 'user').slice(-1)[0]?.content ?? ''), conversaTexto: semAcento(conversa.map((m) => m.content).join('\n')), textoPaciente: semAcento(conversa.filter((m) => m.role === 'user').map((m) => m.content).join('\n')), textoPacienteAnterior: mem.anterior ? semAcento(mem.anterior.split('\n').filter((l) => l.startsWith('Paciente: ')).map((l) => l.slice(10)).join('\n')) : undefined, pedidoOrcamento: PEDIU_ORCAMENTO.test(conversa.filter((m) => m.role === 'user').slice(-4).map((m) => semAcento(m.content)).join(' \n ')), saida: { confirmacoes: [], usadas: [] } };
  // "consulta nova ou retorno?" já perguntado nesta conversa (mesmo sem ferramenta) e o paciente escreveu depois: não pergunta de novo
  const perguntaTipo = conversa.map((m) => m.role === 'assistant' && /\bnova ou (um )?retorno\b/.test(semAcento(m.content))).lastIndexOf(true);
  c.respondeuTipo = perguntaTipo >= 0 && conversa.slice(perguntaTipo + 1).some((m) => m.role === 'user');
  // custo: o começo da conversa (serviço, unidade, preço, orçamento, informação) vai no modelo barato; a partir do momento em que
  // horários foram mostrados (escolha, cadastro, pagamento, pix, agendamento) e na correção da trava, sempre o modelo principal.
  // Testes 18/11: o gpt-4.1-mini se perdia no cadastro de paciente novo (sexo/nome/pagamento) e deixava de agendar.
  // combo em jogo (várias etapas, uma de cada vez): também vai no principal
  const comboEmJogo = Object.values(mem.servicos).some((x) => x.pacote) || Object.keys(mem.etapas ?? {}).length > 0;
  // RETORNO (achar o cadastro, conferir a consulta anterior): também no principal (19/11: o mini não buscava o cadastro e só repetia a pergunta da unidade)
  const retornoEmJogo = Object.values(mem.tipoConsulta ?? {}).includes('retorno') || /\bretorno\b|\bretornar\b/.test((c.textoPaciente ?? '').replace(/nao (e|eh|sou de|quero) (um |o )?retorno/g, ''));
  const etapaDeAgendar = comboEmJogo || retornoEmJogo || Object.keys(mem.slots).length > 0 || Boolean(mem.paciente) || mem.agendados.length > 0 || Boolean(mem.pix);
  // paciente de ANÚNCIO, até os horários serem mostrados: modelo principal (a 1ª resposta com valor + horários por unidade decide se ele agenda)
  const anuncioAbrindo = Boolean(mem.anuncio) && !Object.keys(mem.slots).length;
  // retomada de conversa anterior: entender onde parou (dados, horário escolhido) também vai no modelo principal
  const retomada = Boolean(mem.anterior) && !Object.keys(mem.slots).length;
  const leve = env.iaModeloOpenaiLeve && env.iaModeloOpenaiLeve !== 'off' && !etapaDeAgendar && !anuncioAbrindo && !retomada ? env.iaModeloOpenaiLeve : undefined;
  let resposta = await pensar(system, conversa, c, leve);
  // conferência: médico ou valor que não veio do Clinilink -> refaz UMA vez, obrigando a consultar; se insistir, não envia o inventado
  const doPaciente = conversa.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  const fontesDe = () => [...(c.saida.dados ?? []), JSON.stringify(listaUnidades), JSON.stringify(proximosFeriados(hoje, 120)), env.clinicHorario, env.clinicHorarioSetores, env.clinicName, 'Clinex', JSON.stringify({ servicos: mem.servicos, slots: mem.slots, orcamento: mem.orcamento, combos: mem.combosOferecidos, paciente: mem.paciente })];
  const agendouSemAgendar = (t: string) => !c.saida.confirmacoes.length && !mem.agendados.length && /\b(ficou|esta|está|foi|ja esta|já está) (agendad|marcad|confirmad|reservad)\w*|\bagendamento (feito|confirmado|realizado)\b/i.test(t);
  // "encontrei o cadastro" sem ter procurado (caso real: disse que achou a Joana sem chamar buscar_paciente)
  const cadastroInventado = (t: string) => /(?<!n[aã]o )\b(encontrei|achei|localizei)\b.{0,20}\bcadastro\b/i.test(t) && !mem.paciente?.id && !(c.saida.dados ?? []).some((d) => d.includes('"encontrado":true'));
  // recalculado a cada conferência: a 2ª tentativa pode ter acabado de consultar o combo
  const temCombo = () => Object.values(mem.servicos).some((x) => x.pacote || x.combo) || Boolean(mem.combosOferecidos?.length) || Boolean(Object.keys(mem.etapas ?? {}).length) || Boolean(mem.ultimasOpcoes?.some((o) => o.id.startsWith('combo'))) || (c.saida.dados ?? []).some((d) => /combo/i.test(d)) || /\bcombos?\b/i.test(doPaciente);
  const comboEscolhido = Object.keys(mem.etapas ?? {}).length > 0;
  /**
   * TRAVA DE UNIDADE (caso real 30/11, gravíssimo: "temos endocrinologista no Telégrafo", que só tem no Guamá). Regra da clínica: onde
   * cada serviço é atendido vem SEMPRE do Clinilink. Frase afirmativa que cita a unidade + o serviço, e o Clinilink não tem o serviço
   * nessa unidade = resposta refeita (e bloqueada se insistir).
   */
  const unidadeInventada = (t: string): string[] => {
    const vistos = [...(c.unidadesVistas ?? []), ...Object.values(mem.servicos).filter((s) => !s.pacote).map((s) => ({ nome: s.nome, unidades: s.unidades.map((u) => u.nome) }))].filter((s) => s.unidades.length);
    // a pergunta da unidade ("..., *Guamá* ou *Telégrafo*?") e o "temos duas unidades em Belém" não afirmam nada sobre serviço
    const PERGUNTA = /guama\W+ou\W+(no\W+|na\W+)?telegraf|telegraf\W+ou\W+(no\W+|na\W+)?guama|duas unidades em belem/;
    const frasesTodas = semAcento(t).split(/[.!?\n]+/);
    const NEGA = /\bnao\b|\bso (no|na|em)\b|\bsomente\b|\bapenas\b/;
    // "temos nas duas unidades" / "em ambas" (caso real 01/12: Raio-X de ombro, que só tem no Guamá, dito de cabeça na 1ª resposta)
    const DUAS = /\b(em|nas) (nossas|todas as) unidades\b|\bnas unidades\b|\b(nas|em) (duas|ambas)( as)?( unidades)?\b|\bem ambas\b|\btanto no guama quanto no telegraf|\btanto no telegraf\w* quanto no guama|\bguama e (no )?telegraf|\btelegraf\w* e (no )?guama/;
    const erros: string[] = [];
    for (const f of frasesTodas) {
      if (NEGA.test(f) || !DUAS.test(f.replace(/temos duas unidades em belem/g, ''))) continue;
      if (!vistos.length) erros.push('disse que o serviço é feito nas duas unidades SEM consultar o Clinilink: chame buscar_servico e diga só as unidades que vierem nele (regra da clínica: onde cada serviço é feito vem sempre do Clinilink)');
      else { const falta = vistos.find((v) => !(['guama', 'telegraf'] as const).every((k) => v.unidades.some((u) => semAcento(u).includes(k)))); if (falta) erros.push(`disse "nas duas unidades", mas no Clinilink ${falta.nome} só tem em ${falta.unidades.join(', ')}: diga só essa unidade`); }
    }
    // afirma serviço numa unidade sem ter consultado NENHUM serviço nesta conversa ("tem sim, no Guamá")
    if (!vistos.length) {
      const semConsulta = frasesTodas.some((f) => /guama|telegraf/.test(f) && !PERGUNTA.test(f) && !NEGA.test(f) && /\b(temos|fazemos|faz|realiza|realizamos|atende|atendemos|tem sim)\b/.test(f) && !/endereco|fica (na|no)|av\.|avenida|rua\b|horario de funcionamento|funciona/.test(f));
      if (semConsulta) erros.push('afirmou que um serviço é feito numa unidade SEM consultar o Clinilink: chame buscar_servico antes e diga só o que vier');
      return [...new Set(erros)];
    }
    const GENERICAS = new Set(['consulta', 'consultas', 'procedimento', 'avaliacao', 'atendimento', 'especialista']);
    const frases = frasesTodas.filter((f) => !PERGUNTA.test(f));
    for (const [k, nomeUn] of [['telegraf', 'Telégrafo'], ['guama', 'Guamá']] as const) {
      const afirmativas = frases.filter((f) => f.includes(k) && !NEGA.test(f));
      for (const s of vistos) {
        if (s.unidades.some((u) => semAcento(u).includes(k))) continue;
        const chaves = semAcento(s.nome).split(/[^a-z]+/).filter((w) => w.length >= 8 && !GENERICAS.has(w)).map((w) => w.slice(0, 8));
        if (chaves.length && afirmativas.some((f) => chaves.some((w) => f.includes(w)))) erros.push(`disse que ${s.nome} é atendido no ${nomeUn}, mas no Clinilink só tem em ${s.unidades.join(', ')}: diga que no ${nomeUn} não tem e ofereça ${s.unidades.join(' ou ')}`);
      }
    }
    return [...new Set(erros)];
  };
  /**
   * TRAVA "FAZEMOS SIM" (caso real 04/12/2026, protocolo 261204342572: "faz limpeza no ouvido?" -> "Fazemos sim limpeza de ouvido na
   * clínica", e a clínica NÃO faz; no Clinilink o serviço não existe). Dizer que a clínica faz/realiza/oferece um serviço só depois de o
   * Clinilink devolver o serviço nesta conversa. Se a busca não achou, nunca afirmar (nem negar): a equipe confirma.
   */
  const servicoAfirmado = (t: string): string[] => {
    const frases = semAcento(t).split(/[.!?\n]+/);
    const AFIRMA = /\b(fazemos|realizamos|oferecemos|atendemos)\b|\b(temos|faz|tem|realiza) sim\b|\bsim,? (a clinica |a clinex |nos )?(faz|fazemos|temos|realiza|realizamos)\b|\ba clin(ica|ex) (faz|realiza|oferece)\b/;
    const NEGA = /\bnao\b/;
    const afirmativas = frases.filter((f) => AFIRMA.test(f) && !NEGA.test(f) && !/duas unidades em belem|guama\W+ou\W+telegraf|horario|funciona|endereco|ordem de chegada|segunda|sabado|domingo|\d+ ?h\b|convenio|particular|pix|cartao|dinheiro|whatsapp|confirm|verific|\bse (a clinica |a clinex )?(faz|fazemos|realiza|realizamos|temos|tem|oferece)\b/.test(f));
    if (!afirmativas.length) return [];
    const vistos = (c.unidadesVistas?.length ?? 0) + Object.keys(mem.servicos).length + (mem.orcamento ? 1 : 0);
    const palavras = [...new Set((c.naoAchados ?? []).flatMap((x) => x.split(/[^a-z]+/)).filter((w) => w.length >= 5 && !/^(consulta|exame|exames|fazer|clinica|quero|queria|saber)$/.test(w)))];
    if (palavras.length && afirmativas.some((f) => palavras.some((w) => f.includes(w)))) return ['disse que a clínica faz um serviço que o Clinilink NÃO encontrou (buscar_servico deu nao_encontrado): NUNCA diga que faz. Diga que vai confirmar com a equipe se esse procedimento é feito aqui e chame transferir_para_humano com o pedido'];
    if (!vistos) return ['disse que a clínica faz/realiza um serviço SEM consultar o Clinilink: chame buscar_servico com o pedido. Só diga que faz se ele devolver o serviço; se não encontrar, diga que vai confirmar com a equipe e chame transferir_para_humano'];
    return [];
  };
  /**
   * TRAVA "NÃO ENCONTROU = NÃO ENCONTROU" (caso real 09/12/2026: "Hemoglobina (HbA1c): não encontrado exatamente com esse nome, mas temos
   * Carboxihemoglobina por R$ 40,00 (pode ser que seja o exame correto)"). Pedido do usuário: se não encontrou, não sugere nada no lugar.
   * Horário, dia, unidade e cadastro ficam de fora (oferecer outro dia ou a outra unidade é permitido).
   */
  const servicoSubstituto = (t: string): string[] => {
    const frases = semAcento(t).split(/[.!?\n]+/);
    const SUGERE = /\bnao (encontr|ach|localiz)\w*[^.!?\n]{0,90}\b(mas|porem|entretanto|no entanto)\b[^.!?\n]{0,60}\b(temos|tem|existe|ha|encontrei|achei|oferecemos|fazemos)\b|\bpode ser que (seja|esse|este|o exame)\b|\btalvez (seja|esse|este)\b|\bprovavelmente (seja|e o|e a)\b|\bdeve ser o (mesmo|exame)\b|\bseria o (mesmo|exame)\b|\b(exame|servico|procedimento)s? (parecid|similar|semelhant|relacionad|equivalent)\w*|\brelacionad[oa] (a|ao|com)\b/;
    const FORA = /horario|vaga|\bdia\b|\bdata\b|semana|amanha|guama|telegraf|unidade|cadastro|agenda\b|profissional|\bdr\.?\b|\bdra\.?\b/;
    return frases.some((f) => SUGERE.test(f) && !FORA.test(f))
      ? ['ofereceu outro serviço/exame no lugar do que o paciente pediu ("não encontrei, mas temos...", "pode ser que seja", "exame relacionado"): é PROIBIDO. Exame ou serviço que não foi encontrado: diga só que não encontrou e que a equipe confirma; não cite outro no lugar nem some no total']
      : [];
  };
  const regrasDeServico = (t: string) => [
    ...servicoSubstituto(t),
    ...servicoAfirmado(t),
    ...unidadeInventada(t),
    // REGRA DA CLÍNICA (27/11/2026): nunca dizer até que horas ainda tem vaga (atendimento por ordem de chegada)
    ...(/vagas? at[eé]|tem vaga at[eé]|h[aá] vaga at[eé]|vaga ainda at[eé]/i.test(t) ? ['disse até que horas tem vaga: tire isso. Diga só o dia e "a partir das Xh, por ordem de chegada"'] : []),
    // "vou cadastrar" sem ter procurado o cadastro (caso real 24/11: a data veio "08071999", a busca falhou e ela já ia cadastrar o Renato, que existe)
    ...(/\bvou cadastrar\b|\bcadastrar (voc[eê]|como|o paciente|a paciente)\b|\bfazer (o|seu) cadastro\b/i.test(t) && !mem.buscouSemAchar && !mem.paciente?.id ? ['falou em cadastrar sem antes procurar o cadastro: chame buscar_paciente com o nome completo e a data de nascimento (DD/MM/AAAA) e só fale em cadastro novo se ele NÃO for encontrado'] : []),
    ...(!comboEscolhido && /(feit[oa]s?|faz|fazer|realizad[oa]s?)\s+(durante|junto|juntos|na mesma|no mesmo)[^.]{0,40}(consulta|atendimento)|consulta[^.]{0,50}(inclui|incluso|inclusa|j[aá] faz)[^.]{0,30}(ultrass|usg|exame|preventivo)/i.test(t) ? ['disse que o exame é feito junto/durante a consulta ou que a consulta inclui exame (cada serviço é à parte; só no COMBO escolhido)'] : []),
    ...(/\b\d+\s*(a|e|ou)?\s*\d*\s*dias?\s*(úteis|uteis)\b|resultados?[^.]{0,40}(fica|ficam|sai|saem)[^.]{0,20}pront/i.test(t) && !fontesDe().join(' ').match(/dias? (úteis|uteis)|prazo/i) ? ['informou prazo de resultado que não veio do Clinilink (a equipe confirma)'] : []),
    ...(/jejum de \d+|\d+\s*(a\s*\d+\s*)?horas de jejum/i.test(t) && !fontesDe().join(' ').match(/jejum/i) ? ['informou jejum/preparo que não veio do Clinilink (só o preparo cadastrado; sem ele, a equipe confirma)'] : []),
  ];
  const regras = (t: string) => [...regrasDeServico(t), ...(/\b(vamos|vou|podemos|pode(mos)?|a gente vai) manter o (valor|preço|preco)\b|\bmanter (o )?(valor|preço|preco) (combinado|antigo|anterior|que (voce|você) pagou)\b/i.test(t) ? ['promessa de manter valor/condição (só a equipe pode confirmar valor combinado antes; transfira para a equipe)'] : []), ...(/\bcombo\b/i.test(t) && !temCombo() ? ['"combo" sem combo nesta conversa (não cite combo que não existe no atendimento)'] : []), ...(/\b(ja |já )?te retorno\b|\bvou te retornar\b|\bte dou um retorno\b/i.test(t) ? ['"te retorno" (você não retorna depois: se a equipe vai continuar, diga que a equipe vai mandar e transfira)'] : []),...(agendouSemAgendar(t) ? ['"agendado" sem ter agendado (o agendamento só existe depois da ferramenta agendar dar certo; diga que vai reservar e peça o que falta)'] : []), ...(cadastroInventado(t) ? ['"encontrei o cadastro" sem ter consultado (chame buscar_paciente antes de dizer que achou)'] : [])];
  let ruins = c.saida.confirmacoes.length ? [] : [...inventados(resposta.texto, fontesDe(), doPaciente), ...regras(resposta.texto)];
  if (ruins.length) {
    evt('erro', { mensagem: 'IA: resposta com dado que não veio do Clinilink (refazendo)', itens: ruins, rascunho: resposta.texto.slice(0, 400) });
    const correcao: Msg[] = [...conversa, { role: 'assistant', content: resposta.texto }, { role: 'user', content: '[CHECAGEM INTERNA DO SISTEMA, não é o paciente] Sua última resposta citou ' + ruins.join(', ') + ', que NÃO veio das ferramentas. Isso é proibido. Consulte agora as ferramentas (buscar_servico, servico_com_profissional, ver_horarios, buscar_paciente, orcar_exames) e reescreva a resposta ao paciente usando SOMENTE os profissionais e valores que elas devolverem. Não mencione esta checagem.' }];
    const gastoAntes = resposta.uso;
    resposta = await pensar(system, correcao, c);
    resposta = { ...resposta, uso: somarUso(gastoAntes, resposta.uso) }; // a 1ª tentativa também foi paga
    ruins = [...inventados(resposta.texto, fontesDe(), doPaciente), ...regras(resposta.texto)];
    if (ruins.length) {
      evt('erro', { mensagem: 'IA: insistiu em dado que não veio do Clinilink; resposta bloqueada', itens: ruins, rascunho: resposta.texto.slice(0, 400) });
      resposta = { ...resposta, texto: 'Deixa eu confirmar essa informação certinho no sistema. Vou chamar alguém da equipe pra te passar os dados corretos, só um instante.' };
      c.saida.handoff = { motivo: 'Amanda IA bloqueada pela trava de veracidade (citou profissional ou valor que não veio do Clinilink: ' + ruins.join(', ') + '). Conferir o pedido do paciente e responder.' };
    }
  }
  let texto = acabamento(resposta.texto);
  // agendou: a confirmação oficial já traz tudo; do texto do modelo só fica o que for do pix (chave/comprovante), nunca o resumo repetido
  // HORÁRIO COMERCIAL e agendou: sem confirmação ao paciente; próxima etapa do combo, ou a forma de pagamento e a equipe assume
  if (c.saida.agendouComercial) {
    const ac = c.saida.agendouComercial;
    // não diz que está reservado: quem passa as informações do agendamento é a equipe (regra de 16/11/2026)
    if (ac.proxima) texto = `Perfeito! ${ac.proxima}`;
    else if (ac.retorno) {
      // retorno não tem pagamento: a equipe só envia a confirmação
      texto = `Perfeito${ac.primeiroNome ? `, ${ac.primeiroNome}` : ''}! A equipe já te envia a confirmação do seu retorno por aqui.`;
      c.saida.handoff = { motivo: 'RETORNO agendado pela Amanda (sem custo; consulta anterior conferida no Clinilink). Falta: enviar a confirmação ao paciente (a confirmação pronta está na nota interna).' };
    } else {
      texto = `Perfeito${ac.primeiroNome ? `, ${ac.primeiroNome}` : ''}! Qual a sua forma de pagamento?`;
      // lista o que ficou agendado: se o paciente pediu outro serviço que não está aqui, a equipe vê na hora (caso real 30/11: colposcopia ficou de fora)
      const feitos = c.mem.agendados.map((a) => a.resumo);
      c.saida.handoff = { motivo: `Agendamento feito pela Amanda (horário comercial)${feitos.length ? `: ${feitos.join('; ')}` : ''}. Falta: combinar a forma de pagamento e enviar a confirmação ao paciente (a confirmação pronta está na nota interna). Confira se o paciente pediu algum outro serviço que não está nesta lista.` };
    }
  }
  // depois de agendar, a confirmação oficial já traz tudo (inclusive a próxima etapa do combo); do texto do modelo só fica o do pix
  if (c.saida.confirmacoes.length) texto = [...c.saida.confirmacoes, /\bpix\b/i.test(texto) ? texto : ''].filter(Boolean).join('\n\n');
  if (!c.saida.encerrar && !c.saida.handoff && !c.saida.confirmacoes.length && DESPEDIDA.test(c.ultimaDoPaciente ?? '') && /\b(qualquer coisa|estou a disposicao|estou à disposição|e so chamar|é só chamar|ate (mais|logo)|até (mais|logo)|boa sorte|tenha um (otimo|ótimo|bom))\b/i.test(texto) && !/\?\s*$/.test(texto)) c.saida.encerrar = true;
  // foto IMPRESSA lida e valores informados: a conversa vai para a equipe montar o orçamento (regra da clínica)
  if (mem.fotoOrcamento && !c.saida.handoff && /R\$\s?\d/.test(texto)) {
    mem.fotoOrcamento = false;
    c.saida.handoff = { motivo: `Orçamento a partir de foto (texto impresso). A Amanda já informou os valores da tabela; montar o orçamento. Resumo enviado ao paciente: ${texto.replace(/\s+/g, ' ').slice(0, 700)}` };
    // a conversa vai para a equipe: tira a pergunta final ("quer agendar a coleta?") e a frase solta sobre a equipe, e fecha com o aviso certo
    texto = texto.split(/\n{2,}/).filter((p) => !/\?\s*$/.test(p.trim()) && !/\bequipe\b/i.test(p)).join('\n\n').trim();
    texto += '\n\nAgora a nossa equipe vai montar o seu orçamento e já te chama por aqui.';
  }
  // 2 tentativas sem entender/ler e a terceira igual: passa para a equipe (caso real: 4 vezes "não consegui ler a foto")
  const NAO_ENTENDI = /n[aã]o consegui (ler|identificar|entender|ouvir)/i;
  if (!c.saida.handoff && NAO_ENTENDI.test(texto) && conversa.filter((m) => m.role === 'assistant').slice(-2).filter((m) => NAO_ENTENDI.test(m.content)).length >= 2) {
    texto = 'Pra não te fazer perder tempo, vou passar pra alguém da equipe te ajudar com isso. Só um instante.';
    c.saida.handoff = { motivo: 'A Amanda não conseguiu entender o pedido depois de 2 tentativas (foto/áudio/mensagem). Ver a conversa e atender.' };
  }
  // REGRA DA CLÍNICA (19/11/2026): RETORNO é agendado pela EQUIPE. Paciente pediu retorno (ou respondeu "retorno" à pergunta): transfere, com texto fixo.
  const pediuRetorno = Object.values(mem.tipoConsulta ?? {}).includes('retorno') || /\bretorno\b|\bretornar\b/.test((c.textoPaciente ?? '').replace(/nao (e|eh|sou de|quero) (um |o )?retorno/g, ''));
  if (pediuRetorno && !c.saida.confirmacoes.length && !c.saida.agendouComercial && !c.saida.encerrar) {
    const saud = texto.match(/^\s*(bom dia|boa tarde|boa noite|ol[aá]|oi)[!,.]?\s*(sou a amanda, da clinex[.!]?)?/i)?.[0]?.trim();
    texto = `${saud ? `${saud} ` : ''}Certo! O agendamento do retorno é feito pela nossa equipe. Já estou passando seu pedido e eles vão falar com você por aqui.`;
    if (!c.saida.handoff) c.saida.handoff = { motivo: `Paciente pediu RETORNO de consulta: a equipe confere a consulta anterior e agenda o retorno. Última mensagem: "${(conversa.filter((m) => m.role === 'user').slice(-1)[0]?.content ?? '').slice(0, 300)}"` };
  }
  if (!texto && c.saida.handoff) texto = 'Vou passar pra alguém da equipe te ajudar com isso. Só um instante.';
  if (!texto) return null;
  // foto de pedido de exame vai para a equipe: texto FIXO (pedido do usuário 18/11: sem "tá bom?" nem "posso ajudar em mais alguma coisa?"); só a saudação do 1º contato fica
  // REGRA DA CLÍNICA (23/11/2026): pedido de ORÇAMENTO (ou de valores de exames) vai SEMPRE para a equipe, sem a IA citar valores
  if (c.pedidoOrcamento && !c.saida.confirmacoes.length && !c.saida.agendouComercial) {
    const saud = texto.match(/^\s*(bom dia|boa tarde|boa noite|ol[aá]|oi)[!,.]?\s*(sou a amanda, da clinex[.!]?)?/i)?.[0]?.trim();
    texto = `${saud ? `${saud} ` : ''}Certo! O orçamento é feito pela nossa equipe. Já estou passando seu pedido e eles vão te responder por aqui com os valores.`;
    c.saida.handoff = { motivo: `Paciente pediu ORÇAMENTO: a equipe monta e envia os valores. Pedido: "${conversa.filter((m) => m.role === 'user').slice(-4).map((m) => m.content).join(' | ').slice(0, 400)}"` };
  }
  if (c.saida.pedidoNaEquipe) {
    const saudacao = texto.match(/^\s*(bom dia|boa tarde|boa noite|ol[aá]|oi)[!,.]?\s*(sou a amanda, da clinex[.!]?)?/i)?.[0]?.trim();
    texto = `${saudacao ? `${saudacao} ` : ''}Recebi seu pedido de exame e já estou encaminhando para a equipe analisar. Eles vão responder aqui em breve com as informações.`;
  }
  return { texto, notas: c.saida.notas ?? [], handoff: c.saida.handoff, encerrar: Boolean(c.saida.encerrar), agendou: c.saida.confirmacoes.length > 0 || Boolean(c.saida.agendouComercial), mem, resposta };
}
