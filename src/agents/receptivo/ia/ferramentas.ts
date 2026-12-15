/**
 * Amanda IA: as FERRAMENTAS que o modelo usa. O modelo conduz a conversa; as regras da clínica ficam aqui, em código, e ele não tem como
 * desobedecer: só existe horário que veio do Clinilink (por id), agendas de manhã e de tarde (exame só de manhã voltou a ser opcional: EXAMES_SO_MANHA), nada de horário que já passou,
 * cadastro só com nome, nascimento e sexo (CPF opcional), agendamento só de horário oferecido e conferido de novo na hora de gravar.
 */
import type { Comprovante } from '../../../lib/comprovante.js';
import type { PedidoLido } from '../../../lib/pedidoMedico.js';
import { exibir, exibirLista, prepararGeneros } from '../../../lib/genero.js';
import { escolherExames } from '../../../lib/interpretarExames.js';
import { env } from '../../../lib/env.js';
import { feriadoEm } from '../../../lib/feriados.js';
import { evt } from '../../../lib/log.js';
import type { Descoberta, Fonte, ItemExame, OrcamentoCombo, Servico, Slot, Unidade } from '../script/catalog.js';
import { cpfValido, mensagemConfirmacao, soTelefone } from '../script/engine.js';
import { chaveEspecialidade, mesmoCadastro } from '../script/clinilinkFonte.js';

export type SlotGuardado = { servicoId: string; unidade: string; slot: Slot };
export type MemoriaIA = {
  v: 1;
  servicos: Record<string, Servico>;
  slots: Record<string, SlotGuardado>;
  proxSlot: number;
  paciente?: { id?: string; nome: string; nascimento?: string };
  orcamento?: { itens: ItemExame[] };
  agendados: { servicoId: string; ymd: string; resumo: string }[];
  /** combos em andamento: o serviço de cada etapa (para agendar uma de cada vez) */
  etapas?: Record<string, { combo: string; comboServicoId: string; comboRotulo: string; etapa: number; de: number; rotulo: string; valor?: number; feita?: boolean; medicos?: string[] }>;
  planos?: Record<string, { etapas: string[][]; medicos: (string[] | undefined)[] }>; // etapas de cada combo (serviços do mesmo médico juntos)
  ate?: string;
  transferiu?: boolean; // a IA passou a conversa para a equipe
  pix?: { valor?: number; transacao?: string; em: string };
  fotoOrcamento?: boolean; // o paciente mandou foto IMPRESSA: depois de informar os valores, a conversa vai para a equipe montar o orçamento // comprovante de pix conferido (só com ele o agendamento pago por pix é gravado)
  combosVistos?: string[];
  ultimasOpcoes?: { id: string; nome: string }[]; // a última lista de opções mostrada (para abrir pelo nome, se o id vier errado)
  buscouSemAchar?: boolean; // buscar_paciente (ou o agendar) procurou o cadastro e NÃO achou: só então pode falar em cadastro novo
  orcamentosCombo?: Record<string, OrcamentoCombo>; // orçamento do combo no Clinilink (por comboId): as próximas etapas usam o mesmo
  perguntouTipo?: Record<string, number>; // consulta: já perguntou 'nova ou retorno?' (tamanho do texto do paciente naquele momento)
  tipoConsulta?: Record<string, 'nova' | 'retorno'>; // consulta: o paciente disse se é consulta nova ou retorno (por servico_id)
  retornos?: Record<string, { base: string; ultima: string; profissional?: string }>; // serviços de retorno conferidos (servico_id do retorno -> consulta anterior)
  /** a conversa veio de ANÚNCIO (Click-to-WhatsApp ou link de campanha): a Amanda vai direto ao valor e aos horários (pedido do usuário em 01/12/2026) */
  anuncio?: { titulo: string; texto?: string };
  cadastroPendente?: { id: string; nome: string; em: number }; // cadastro parecido (mesmo nascimento) esperando o paciente dizer se é ele (em = tamanho do texto do paciente na pergunta)
  cadastrosRecusados?: string[]; // cadastros parecidos que o paciente disse que NÃO são dele
  anuncioVisto?: boolean; // já conferiu se a conversa veio de anúncio (uma vez por atendimento)
  anteriorVisto?: boolean; // já leu os atendimentos anteriores do número (uma vez por atendimento; caso real 15/12/2026)
  anterior?: string; // transcrição curta do(s) atendimento(s) anterior(es) das últimas 36 h, para continuar de onde parou
  combosOferecidos?: { combo: string; total: string; economia: string }[]; // combos já citados (o valor deles é dado real) // serviços cujos combos já foram consultados (a sugestão é feita uma vez só)
};
export const memoriaNova = (): MemoriaIA => ({ v: 1, servicos: {}, slots: {}, proxSlot: 1, agendados: [] });

export type Contexto = {
  fonte: Fonte;
  mem: MemoriaIA;
  /** unidades REAIS (Clinilink) de cada serviço visto nesta resposta: a trava de unidade confere o texto contra isto */
  unidadesVistas?: { nome: string; unidades: string[] }[];
  /** pedidos que o buscar_servico NÃO achou no Clinilink nesta resposta (trava: nunca dizer que a clínica faz) */
  naoAchados?: string[];
  telefone: string; // WhatsApp do paciente
  agora: Date;
  lerComprovante?: () => Promise<Comprovante | null>; // a última imagem da conversa, lida como comprovante
  ultimaDoPaciente?: string; // a última mensagem do paciente (sem acento, minúscula)
  conversaTexto?: string; // a conversa recente inteira, dos dois lados (sem acento, minúscula)
  textoPaciente?: string; // só o que o paciente escreveu na conversa recente (sem acento, minúscula)
  textoPacienteAnterior?: string; // o que ele escreveu no atendimento anterior (retomada, 15/12/2026): vale só para unidade e consulta nova/retorno
  respondeuTipo?: boolean; // a Amanda já perguntou "consulta nova ou retorno?" na conversa (com ou sem ferramenta) e o paciente escreveu depois
  pedidoOrcamento?: boolean; // o paciente pediu ORÇAMENTO: regra da clínica, vai para o atendimento principal (a IA não monta)
  lerPedidos?: () => Promise<(PedidoLido | null)[]>; // TODAS as imagens recentes do paciente, cada uma lida como pedido médico (álbum de fotos)
  /** preenchidos pelas ferramentas: o que o código faz depois da resposta */
  /** horário comercial: agenda sem perguntar o pagamento antes; a confirmação vira nota interna; depois a equipe assume */
  modoComercial?: boolean;
  saida: { pedidoNaEquipe?: boolean; notas?: string[]; agendouComercial?: { proxima?: string; primeiroNome?: string; retorno?: boolean }; confirmacoes: string[]; handoff?: { motivo: string; urgente?: boolean }; encerrar?: boolean; usadas: string[]; dados?: string[] /* resultados das ferramentas nesta resposta */ };
};

// ------------------------------------------------------------------------------------------------ datas
const tz = () => env.timezone;
const ymdDe = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hmDe = (d: Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: tz(), hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const somaDias = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function dataFalada(ymd: string, hoje: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  const base = `${SEMANA[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return ymd === hoje ? `hoje (${base})` : ymd === somaDias(hoje, 1) ? `amanhã (${base})` : base;
}
const horaFalada = (hm: string) => { const [h, m] = hm.slice(0, 5).split(':'); return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`; };
const reais = (v: number) => `R$ ${v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Data de nascimento no formato do Clinilink (AAAA-MM-DD). Aceita 08/07/1999, 8/7/1999, 08-07-1999, 08.07.99 e 1999-07-08.
 * Caso real: a IA mandava "08/07/1999" e o Clinilink recusava o cadastro (DATA_INVALIDA); a busca por nome + nascimento nunca achava ninguém.
 */
export function isoNascimento(v: unknown): string | undefined {
  const t = String(v ?? '').trim();
  let d: number, m: number, a: number;
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  // também com espaço ("02/12 /79") e SEM separador: "08071999", "080799" (caso real 24/11: "08071999" era "data inválida" e ela ia cadastrar de novo)
  const br = t.match(/^(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})\s*[\/.\- ]\s*(\d{2}|\d{4})$/) ?? t.match(/^(\d{2})(\d{2})(\d{4}|\d{2})$/);
  if (iso) { a = +iso[1]; m = +iso[2]; d = +iso[3]; }
  else if (br) { d = +br[1]; m = +br[2]; a = +br[3]; if (br[3].length === 2) a += a > (new Date().getFullYear() % 100) ? 1900 : 2000; }
  else return undefined;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  if (a < 1900 || dt.getTime() > Date.now()) return undefined;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * REGRA DA CLÍNICA (24/11/2026, horários por setor; trava em código desde 26/11 porque só o prompt não segurou: a Amanda ofereceu coleta
 * do Check Up 10 às 14h no Guamá). Devolve a hora-limite da MANHÃ em que o serviço pode começar nesta unidade, ou null (sem restrição):
 *   coleta no Telégrafo: só de manhã, até 10h30 (PCCU e secreção podem à tarde)
 *   coleta no Guamá com exame de jejum: só de manhã, até 11h
 *   eletrocardiograma e raio-X no Guamá: só de manhã, até 11h30 (sábado até 10h30)
 */
const SECRECAO = /papanic|pccu|preventiv|secrec|gram\b|citolog|cultura de secrec/;
const JEJUM = /jejum|glic|colesterol|triglicer|lipid|insulin|ferro|ferritin|vitamina|ureia|creatinin|acido urico|tgo|tgp|gama|check ?up/;
export function limiteDoSetor(sv: Servico, unidade: string, ymd: string): string | null {
  const itens = (sv.combo?.itens ?? []).map((i) => ({ nome: norm(i.nome), lab: Boolean(i.lab) }));
  const nomes = [sv.nome, sv.nomeBruto ?? '', sv.frase, ...itens.map((i) => i.nome)].map(norm).join(' | ');
  const u = norm(unidade);
  const guama = /guama/.test(u), telegrafo = /telegraf/.test(u);
  const lab = /labor/.test(norm(sv.categoria ?? '')) || itens.some((i) => i.lab) || /\bcoleta\b|hemograma|glicemia|colesterol|triglicer|urina|fezes|parasitol|\btsh\b|\bpsa\b|vitamina|ferritin|insulin/.test(nomes);
  const soSecrecao = lab && (itens.length ? itens.filter((i) => i.lab || !itens.some((x) => x.lab)).every((i) => SECRECAO.test(i.nome)) : SECRECAO.test(nomes) && !JEJUM.test(nomes));
  const sabado = new Date(`${ymd}T12:00:00Z`).getUTCDay() === 6;
  const limites: string[] = [];
  if (lab && !soSecrecao && telegrafo) limites.push('10:30');
  if (lab && !soSecrecao && guama && (JEJUM.test(nomes) || /jejum/.test(norm(sv.preparo ?? '')))) limites.push('11:00');
  if (guama && /eletrocardio|\becg\b|raio|\brx\b|radiograf/.test(nomes)) limites.push(sabado ? '10:30' : '11:30');
  return limites.length ? limites.sort()[0] : null;
}
/** O horário respeita a regra do setor? (manhã, e a agenda/vaga começa até a hora-limite) */
/** Até onde a Amanda procura horário: primeiro 21 dias; sem vaga, até 45 (09/12/2026). */
const JANELA_PERTO = 21, JANELA_LONGE = 45;
const respeitaSetor = (sv: Servico, unidade: string, sl: Slot) => { const lim = limiteDoSetor(sv, unidade, sl.ymd); return !lim || (sl.turno === 'manhã' && sl.inicio <= lim && (!sl.livre || sl.livre <= lim)); };

/** Horário que já passou (ou cujo período já está no fim) nunca é oferecido nem agendado. */
function jaPassou(sl: Slot, agora: Date): boolean {
  const hoje = ymdDe(agora);
  if (sl.ymd < hoje) return true;
  if (sl.ymd > hoje) return false;
  const hm = hmDe(agora);
  // a fonte já tirou as vagas de hoje que passaram: se sobrou vaga (livre), o período ainda atende
  if (sl.livre) return sl.livre < hm;
  if (sl.turno === 'manhã' && hm >= '12:00') return true;
  if (hm >= '17:00') return true;
  // atendimento por ordem de chegada: o período já começou há mais de 1 h, não oferece
  const [h, m] = sl.inicio.split(':').map(Number);
  const [ha, ma] = hm.split(':').map(Number);
  return ha * 60 + ma > h * 60 + m + 60;
}

// ------------------------------------------------------------------------------------------------ como o modelo vê um serviço
/** Profissional de TESTE cadastrado no Clinilink ("... (teste Sistema Não Agenda)"): nunca aparece nem é agendado. */
export const ehTeste = (n?: string) => /\bteste\b|n[aã]o agenda/i.test(n ?? '');
function nomesMedicos(nomes: string[]): string[] { return exibirLista(nomes.filter((n) => n && !ehTeste(n))); }

async function planoDoCombo(pac: NonNullable<Servico['pacote']>, c: Contexto): Promise<{ etapas: string[][]; medicos: (string[] | undefined)[] }> {
  const salvo = c.mem.planos?.[pac.id];
  if (salvo) return salvo;
  const p = c.fonte.etapasJuntas ? await c.fonte.etapasJuntas(pac).catch(() => undefined) : undefined;
  const plano = p ?? { etapas: pac.etapas, medicos: pac.etapas.map(() => undefined) };
  (c.mem.planos ??= {})[pac.id] = plano;
  return plano;
}

async function resumoServico(sv: Servico, c: Contexto, chave = sv.id) {
  c.mem.servicos[chave] = sv;
  await prepararGeneros(sv.unidades.flatMap((u) => [...(u.profissionais ?? []), ...(u.porServico ?? []).flatMap((x) => x.profissionais)]));
  return {
    servico_id: chave,
    nome: sv.frase,
    tipo: sv.tipo,
    profissional_escolhido: sv.profissional ? exibir(sv.profissional.nome) : undefined,
    preco: sv.precoTexto || 'sem valor cadastrado (não informe valor; a equipe confirma)',
    unidades: sv.unidades.map((u) => ({
      unidade: u.nome,
      profissionais: nomesMedicos(u.profissionais ?? []),
      ...(u.porServico?.length ? { quem_faz_cada_servico: u.porServico.map((x) => ({ servico: x.nome, profissionais: nomesMedicos(x.profissionais) })) } : {}),
      ...(u.precoPix && sv.combo ? { valor_nesta_unidade: reais(u.precoPix) } : {}),
    })),
    ...(sv.detalhe ? { detalhe: sv.detalhe } : {}),
    ...(sv.preparo ? { preparo: sv.preparo } : {}),
    ...(sv.pacote ? { combo: { etapas: (await planoDoCombo(sv.pacote, c)).etapas.map((ids, i) => ({ etapa: i + 1, itens: ids.map((id) => sv.pacote!.itens.find((x) => x.id === id)?.nome).filter(Boolean) })), observacao: 'Combo: NÃO tem unidades nem profissionais próprios aqui. NUNCA cite médico ou unidade do combo antes de chamar etapa_do_combo (cada etapa devolve as unidades e os profissionais reais dela). Para agendar, chame etapa_do_combo(etapa 1), mostre as unidades/profissionais que ela devolver e siga etapa por etapa.' } } : {}),
    ...(sv.unidades.length === 0 && !sv.pacote ? { aviso: 'sem unidade com agenda aberta' } : {}),
  };
}

/** O que o paciente escreveu, com o atendimento anterior antes (retomada): para unidade e consulta nova/retorno, o que ele já respondeu lá vale. */
const comAnterior = (c: Contexto) => [c.textoPacienteAnterior, c.textoPaciente].filter(Boolean).join('\n');
/** Unidade que o paciente escolheu (a última citada por ele), em forma normalizada: 'guama' | 'telegraf'. */
function unidadeEscolhida(c: Contexto): 'guama' | 'telegraf' | undefined {
  const t = comAnterior(c);
  const g = t.lastIndexOf('guama'), tg = t.lastIndexOf('telegraf');
  if (g < 0 && tg < 0) return undefined;
  return g > tg ? 'guama' : 'telegraf';
}
const NOME_UNIDADE = { guama: 'Guamá', telegraf: 'Telégrafo' } as const;
/**
 * O serviço NÃO é atendido na unidade que o paciente escolheu: aviso explícito para o modelo
 * (caso real 30/11: escolheu Telégrafo, endocrinologia só tem no Guamá, e ela disse "temos endocrinologista no Telégrafo").
 */
function avisoDeUnidade(unidades: string[] | undefined, c: Contexto): string | undefined {
  const esc = unidadeEscolhida(c);
  if (!esc || !unidades?.length || unidades.some((u) => norm(u).includes(esc))) return undefined;
  return `ATENÇÃO: este serviço NÃO é atendido no ${NOME_UNIDADE[esc]} (unidade que o paciente escolheu); só em: ${unidades.join(', ')}. Diga isso ao paciente com clareza ("No ${NOME_UNIDADE[esc]} não temos ..., só no ${unidades[0]}") e pergunte se pode ser lá. NUNCA diga que tem no ${NOME_UNIDADE[esc]}.`;
}

async function descobertaParaModelo(d: Descoberta, c: Contexto): Promise<unknown> {
  if (!d) return { resultado: 'nao_encontrado', orientacao: 'Não achei esse serviço no catálogo. Pergunte ao paciente como está escrito no pedido médico ou ofereça passar para a equipe. Nunca diga que a clínica não faz.' };
  if ('servico' in d) { const unsReais = d.servico.pacote ? [] : d.servico.unidades.map((u) => u.nome); if (unsReais.length) (c.unidadesVistas ??= []).push({ nome: d.servico.nome, unidades: unsReais }); const aviso = avisoDeUnidade(unsReais, c); return { resultado: 'servico', ...(await resumoServico(d.servico, c)), ...(aviso ? { aviso_unidade: aviso } : {}) }; }
  if ('opcoes' in d) {
    // cada opção com as UNIDADES onde é atendida (antes só ia o nome e o modelo presumia a unidade escolhida pelo paciente)
    const ops = await Promise.all(d.opcoes.map(async (o, i) => {
      const r = i < 8 ? await c.fonte.resolver(o.id).catch(() => undefined) : undefined;
      // combo (pacote) não tem unidade própria (as unidades vêm em cada etapa): lista vazia = NÃO SEI, nunca "não tem" (caso real 30/11: Check-up 10 no Telégrafo)
      const unidades = r && 'servico' in r && !r.servico.pacote && r.servico.unidades.length ? r.servico.unidades.map((u) => u.nome) : undefined;
      if (unidades) (c.unidadesVistas ??= []).push({ nome: o.nome, unidades });
      // preço de cada opção (caso real 01/12: "qual o valor do beta hcg" -> listou qualitativo x quantitativo sem valor e repetiu a lista)
      const preco = r && 'servico' in r && r.servico.precoTexto ? r.servico.precoTexto : undefined;
      return { servico_id: o.id, nome: o.nome, ...(unidades ? { unidades } : {}), ...(preco ? { preco } : {}) };
    }));
    const esc = unidadeEscolhida(c);
    const comUnidade = ops.filter((o) => o.unidades);
    const nenhumaNaEscolhida = esc && ops.length > 0 && comUnidade.length === ops.length && comUnidade.every((o) => o.unidades!.length > 0 && !o.unidades!.some((u) => norm(u).includes(esc)));
    const outras = [...new Set(comUnidade.flatMap((o) => o.unidades!))];
    return { resultado: 'varias_opcoes', opcoes: ops,
      ...(nenhumaNaEscolhida ? { aviso_unidade: `ATENÇÃO: NENHUMA destas opções é atendida no ${NOME_UNIDADE[esc!]} (unidade que o paciente escolheu); só em: ${outras.join(', ') || 'nenhuma unidade com agenda'}. Diga isso ao paciente com clareza e pergunte se pode ser ${outras.length === 1 ? `no ${outras[0]}` : 'na outra unidade'}. NUNCA diga que tem no ${NOME_UNIDADE[esc!]}.` } : {}),
      orientacao: 'Cada opção traz as unidades onde é atendida: NUNCA diga que uma opção é atendida numa unidade que não está na lista dela. ' + 'Se o paciente perguntou o VALOR: já diga o valor de cada opção (campo preco, sem inventar) e pergunte qual o pedido médico indica; nunca mande a lista sem os valores nem repita a lista. ' + 'Se o paciente JÁ disse qual destas quer (ex.: pediu consulta e uma delas é a consulta), NÃO pergunte: chame abrir_servico com ela agora. Senão, pergunte qual delas (liste em linhas curtas). Quando ele responder, chame abrir_servico com o servico_id escolhido (não busque de novo nem repita a lista).' };
  }
  if ('semAgenda' in d) return { resultado: 'sem_agenda', servico: d.semAgenda, orientacao: 'Existe, mas sem vaga aberta agora. Ofereça passar para a equipe verificar.' };
  if ('naoAchouServico' in d) return { resultado: 'nao_encontrado', pedido: d.naoAchouServico, orientacao: 'Não está disponível para agendamento por aqui. Ofereça passar para a equipe.' };
  if ('naoAchouProfissional' in d) return { resultado: 'profissional_nao_encontrado', nome: d.naoAchouProfissional };
  if ('semAgendaProfissional' in d) return { resultado: 'profissional_sem_agenda', nome: d.semAgendaProfissional.nome, alternativa: d.semAgendaProfissional.alternativa ? await resumoServico(d.semAgendaProfissional.alternativa, c) : undefined };
  if ('servicoExterno' in d) return { resultado: 'servico_externo', servico: d.servicoExterno, orientacao: 'Esse serviço é com a equipe (não é agendado por aqui). Use transferir_para_humano.' };
  if ('pedirPedido' in d) return { resultado: 'exames_de_laboratorio', orientacao: 'Pergunte quais exames (pode mandar a foto do pedido médico ou escrever os nomes). Se a pessoa não souber, use sugerir_exames.' };
  return { resultado: 'nao_encontrado' };
}

/**
 * O serviço aberto faz parte de algum combo que sai mais em conta? Anexa ao resultado (uma vez por serviço, no máximo 6 s de espera)
 * para a Amanda citar o combo logo depois do valor. Caso real: o paciente pediu a consulta e só soube do combo porque perguntou.
 */
// ------------------------------------------------------------------------------------------------ consulta nova ou retorno
export const PERGUNTA_TIPO = 'É uma consulta nova ou um retorno?';
/** Consulta avulsa (fora de combo/etapa e que não é o próprio serviço de retorno): passa pela pergunta "nova ou retorno?". */
export const ehConsultaAvulsa = (sv: Servico, mem: MemoriaIA, id = sv.id) => sv.tipo === 'consulta' && !sv.combo && !sv.pacote && !sv.retorno && !mem.etapas?.[id];
/**
 * REGRA DA CLÍNICA (18/11/2026): toda consulta pergunta UMA vez "É uma consulta nova ou um retorno?". Devolve o que o paciente já respondeu.
 * Depois da pergunta (feita por ferramenta ou direto no texto), qualquer resposta sem "retorno" vale como consulta nova: nunca fica em loop.
 * Com `marcar`, registra que a pergunta está sendo feita agora.
 */
function tipoDaConsulta(sv: Servico, c: Contexto, marcar: boolean): 'nova' | 'retorno' | undefined {
  const doPaciente = comAnterior(c);
  // o paciente falou em retorno (e não "não é retorno"): é retorno, diga o modelo o que disser
  const disseRetorno = /\bretorno\b|\bretornar\b/.test(doPaciente.replace(/nao (e|eh|sou de|quero) (um |o )?retorno/g, ''));
  // disse que é nova (expressões completas: "o primeiro"/"a primeira" sozinhos são a escolha de uma opção, não "primeira vez")
  const disseNova = /\bnova\b|\b(sou|paciente) nov[oa]\b|primeira (vez|consulta)|primeiro atendimento|\b1a vez\b|\bnunca (fui|vim|passei|consultei|fiz)\b|consulta normal|nao (e|eh|sou de|quero) (um |o )?retorno/.test(doPaciente);
  // teste 18/11: o modelo trocava a pergunta por "é consulta nova com a Dra. X?" e o "sim" não era entendido; e perguntava sem ferramenta e repetia 3x
  const perguntouEm = c.mem.perguntouTipo?.[sv.id];
  const respondeu = (perguntouEm !== undefined && doPaciente.length > perguntouEm) || c.respondeuTipo === true;
  let tipo: 'nova' | 'retorno' | undefined = c.mem.tipoConsulta?.[sv.id];
  if (disseRetorno) tipo = 'retorno';
  // paciente de ANÚNCIO: consulta nova presumida (sem a pergunta; quem é retorno diz "retorno" e cai na regra do retorno)
  else if (disseNova || respondeu || c.mem.anuncio) tipo = 'nova';
  if (tipo) (c.mem.tipoConsulta ??= {})[sv.id] = tipo;
  else if (marcar && perguntouEm === undefined) (c.mem.perguntouTipo ??= {})[sv.id] = doPaciente.length;
  return tipo;
}
/**
 * Serviço aberto para o modelo: em CONSULTA cujo tipo ainda não se sabe, o valor e os combos ficam de fora até o paciente responder
 * (caso real 18/11: "preciso de clinico geral" virou R$ 90 + combo antes de saber se era retorno, que não tem custo).
 * Consulta nova: valor e combos normais. Retorno: sem valor e sem combo, segue a regra do retorno.
 */
async function servicoParaModelo(r: any, c: Contexto): Promise<unknown> {
  const sv = r?.resultado === 'servico' ? c.mem.servicos[r.servico_id] : undefined;
  if (!sv || !ehConsultaAvulsa(sv, c.mem, r.servico_id)) return comCombos(r, c);
  const tipo = tipoDaConsulta(sv, c, true);
  if (tipo === 'nova') return comCombos(r, c);
  const { preco: _preco, ...semValor } = r;
  if (tipo === 'retorno') return { ...semValor, tipo_consulta: 'retorno', orientacao: 'é RETORNO: o agendamento do retorno é com a EQUIPE (regra da clínica, 19/11). NÃO procure cadastro, NÃO confira consulta anterior, NÃO mostre horários nem valor. Avise numa frase que a equipe vai agendar o retorno e chame transferir_para_humano com o resumo (especialidade, profissional se ele disse, nome e nascimento se já informou).' };
  return { ...semValor, pergunta_obrigatoria: PERGUNTA_TIPO, orientacao: `CONSULTA: antes de falar valor, combo ou horários, pergunte exatamente "${PERGUNTA_TIPO}" ${disseUnidade(c) ? '(o paciente JÁ disse a unidade: pergunte SÓ isso, sem reconfirmar a unidade e sem "confirma que quer no ...?")' : `(pode ir junto com a unidade, ex.: "${PERGUNTA_TIPO} E em qual unidade, *Guamá* ou *Telégrafo*?")`}. NÃO cite valor nem combo nesta resposta. Quando ele responder consulta nova, chame abrir_servico com este servico_id para ter o valor.` };
}

async function comCombos(r: any, c: Contexto): Promise<unknown> {
  // paciente de ANÚNCIO: direto ao serviço do anúncio, sem sugerir combo (e sem a espera de até 6 s da consulta dos combos)
  if (r?.resultado !== 'servico' || r.combo || !c.fonte.combosComServico || c.mem.anuncio) return r;
  const sv = c.mem.servicos[r.servico_id];
  if (!sv || sv.pacote || sv.combo) return r;
  const vistos = (c.mem.combosVistos ??= []);
  if (vistos.includes(sv.id)) return r;
  vistos.push(sv.id);
  const cs = await Promise.race([c.fonte.combosComServico(sv).catch(() => []), new Promise<[]>((ok) => setTimeout(() => ok([]), 6000))]);
  if (!cs.length) return r;
  (c.mem.combosOferecidos ??= []).push(...cs.slice(0, 2).map((x) => ({ combo: x.rotulo, total: reais(x.total), economia: reais(x.economia) })));
  return {
    ...r,
    combos_que_incluem_este_servico: cs.slice(0, 2).map((x) => ({ servico_id: `combo:${x.id}`, combo: x.rotulo, total: reais(x.total), economia: reais(x.economia), inclui: x.texto })),
    orientacao_combo: 'Cite o combo UMA vez, numa linha curta logo depois do valor (nome, o que inclui de forma resumida, valor e economia em negrito), sem insistir, e termine com a pergunta normal da unidade. Se o paciente quiser o combo, abra com abrir_servico(servico_id do combo); se recusar, siga só com o serviço.',
  };
}

/**
 * PACIENTE DE ANÚNCIO (pedido do usuário em 01/12/2026, depois do report de conversão dos anúncios: quem viu horário agendou; quem recebeu
 * só perguntas, "Guamá ou Telégrafo?", "nova ou retorno?", sumiu). O serviço aberto já volta com os próximos horários de CADA unidade que
 * o Clinilink tem para ele (2 por unidade quando são duas, 3 quando é uma só), para a resposta trazer valor + unidade + dia de uma vez.
 * As unidades são só as do Clinilink (regra da clínica); se o paciente já disse a unidade e ela tem o serviço, só ela.
 */
async function ofertaDeAnuncio(r: any, c: Contexto): Promise<unknown> {
  if (!c.mem.anuncio || r?.resultado !== 'servico') return r;
  const sv = c.mem.servicos[r.servico_id];
  if (!sv || sv.pacote || sv.retorno || r.tipo_consulta === 'retorno' || r.pergunta_obrigatoria || !sv.unidades.length) return r;
  if (Object.values(c.mem.slots).some((g) => g.servicoId === sv.id)) return r; // os horários deste serviço já foram mostrados
  const esc = unidadeEscolhida(c);
  const naEscolhida = esc ? sv.unidades.filter((u) => norm(u.nome).includes(esc)) : [];
  const unidades = (naEscolhida.length ? naEscolhida : sv.unidades).slice(0, 2);
  const porUnidade = unidades.length > 1 ? 2 : 3;
  const res = await Promise.all(unidades.map((u) => executar('ver_horarios', { servico_id: sv.id, unidade: u.nome }, c) as Promise<any>));
  const ofertas = res.map((h, i) => {
    const hs: any[] = Array.isArray(h?.horarios) ? h.horarios : [];
    for (const x of hs.slice(porUnidade)) delete c.mem.slots[x.horario_id]; // só ficam os horários mostrados
    const { horarios: _h, lembrete: _l, servico: _s, total_encontrado: _t, ...extras } = h ?? {};
    return { unidade: unidades[i].nome, horarios: hs.slice(0, porUnidade), ...(hs.length ? {} : { sem_vaga: 'sem vaga nos próximos 45 dias nesta unidade' }), ...extras };
  });
  if (!ofertas.some((o) => o.horarios.length)) return r;
  return {
    ...r,
    horarios_por_unidade: ofertas,
    orientacao_anuncio: 'PACIENTE DE ANÚNCIO: responda DIRETO, sem perguntar unidade nem se é consulta nova ou retorno. Formato: uma linha com o serviço e o valor (campo preco); linha em branco; os horários de cada unidade com o nome da unidade em negrito (*Guamá* / *Telégrafo*) e uma linha por horário, numerada em sequência que continua de uma unidade para a outra (1, 2 no Guamá; 3, 4 no Telégrafo), cada uma com dia, período, "a partir das Xh" e o profissional ("com a Dra. X"); feche com "Qual fica melhor pra você?" Unidade com sem_vaga: não mostre. Só estas unidades e estes horários (vieram do Clinilink). Se houver preparo cadastrado, uma linha curta no fim.',
  };
}

/** Despedida ou "não preciso de mais nada" (o atendimento só é finalizado com isso). */
export const DESPEDIDA = /\b(so isso|era (so )?isso|e (so )?isso|mais nada|nada mais|nao (preciso|precisa|quero) (de )?mais|tchau|ate (mais|logo|amanha|breve)|valeu|obrigad[oa]|brigad[oa]|agradec\w*|grat[oa]|tenha um bom|bom dia pra voce|flw|falou)\b/;

/** A opção cujo nome tem TODAS as palavras do pedido (sem acento, sem palavras vazias). Com "unica", só se for uma só. Sem "unica", a de mais palavras em comum. */
function opcaoPeloNome(pedido: string, opcoes: { id: string; nome: string }[], unica: boolean): { id: string; nome: string } | undefined {
  const VAZIAS = new Set(['combo', 'o', 'a', 'de', 'do', 'da', 'e', 'quero', 'fazer', 'agendar', 'marcar', 'exame', 'exames', 'consulta', 'com', 'pra', 'para', 'um', 'uma']);
  const palavras = (x: string) => norm(x).replace(/\(.*?\)|r\$[^,)]*|economiza[^,)]*/g, (m) => (m.startsWith('(') ? m : '')).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !VAZIAS.has(w));
  const q = palavras(pedido);
  if (!q.length) return undefined;
  const nomeCurto = (o: { nome: string }) => o.nome.split(':')[0];
  const pontos = opcoes.map((o) => { const w = new Set(palavras(nomeCurto(o))); return { o, hits: q.filter((x) => w.has(x) || [...w].some((y) => y.length > 4 && (y.startsWith(x) || x.startsWith(y)))).length }; });
  const todas = pontos.filter((p) => p.hits === q.length);
  if (unica) return todas.length === 1 ? todas[0].o : undefined;
  const melhor = pontos.sort((a, b) => b.hits - a.hits)[0];
  return melhor && melhor.hits > 0 && pontos.filter((p) => p.hits === melhor.hits).length === 1 ? melhor.o : undefined;
}

/** A chave lida no comprovante é a chave pix da clínica? Aceita a máscara do banco ("cli***@gmail.com"): as partes visíveis têm de bater. */
export function chaveDaClinica(lida: string, chaveClinica = env.pixKey): boolean {
  const limpa = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
  const l = limpa(lida), k = limpa(chaveClinica);
  if (!l || !k) return false;
  if (l === k) return true;
  // só números (telefone/CPF/CNPJ): compara os dígitos
  if (/^[\d().+\-/]+$/.test(l) && l.replace(/\D/g, '') === k.replace(/\D/g, '')) return true;
  // máscara do banco: * ou • escondem parte; o que aparece tem de estar na mesma ordem e cobrir o começo e o fim
  if (/[*•]/.test(l)) {
    const partes = l.split(/[*•]+/).filter(Boolean);
    // o começo da chave tem de aparecer ("***@gmail.com" serviria para qualquer e-mail) e pelo menos 6 caracteres visíveis
    if (k.includes('@') && (l.split(/[*•]/)[0] ?? '').length < 3) return false; // e-mail: ao menos 3 letras do começo visíveis
    if (/^[*•]/.test(l) || !partes.length || partes.join('').length < 6) return false;
    const re = new RegExp('^' + l.split(/[*•]+/).map((p) => p.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('.+') + '$');
    return re.test(k);
  }
  return false;
}

const acharServico = async (id: string, c: Contexto): Promise<Servico | undefined> => {
  if (c.mem.servicos[id]) return c.mem.servicos[id];
  const d = await c.fonte.resolver(id).catch(() => undefined);
  if (d && 'servico' in d) { c.mem.servicos[id] = d.servico; return d.servico; }
  return undefined;
};
const acharUnidade = (sv: Servico, nome?: string): Unidade | undefined => {
  if (!nome) return sv.unidades.length === 1 ? sv.unidades[0] : undefined;
  const n = norm(nome).replace(/^(unidade|clinex)\s+/, '');
  return sv.unidades.find((u) => norm(u.nome) === n) ?? sv.unidades.find((u) => norm(u.nome).includes(n) || n.includes(norm(u.nome)));
};

// ------------------------------------------------------------------------------------------------ definições (JSON schema)
type Def = { name: string; description: string; parameters: Record<string, unknown> };
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = (description: string) => ({ type: 'string', description });

const TODAS_DEFINICOES: Def[] = [
  { name: 'buscar_servico', description: 'Procura no Clinilink um serviço (consulta, exame, especialidade, combo) ou um profissional pelo nome. Use o que o paciente pediu, de forma limpa (ex.: "ultrassom obstétrica", "consulta ginecologia", "dra camila", "combo feminino", "ultrassom"). Devolve o serviço com unidades, profissionais e preço, ou opções para o paciente escolher.', parameters: obj({ pedido: str('o serviço ou profissional pedido') }, ['pedido']) },
  { name: 'abrir_servico', description: 'Abre um serviço pelo servico_id (de uma lista de opções devolvida antes).', parameters: obj({ servico_id: str('servico_id') }, ['servico_id']) },
  { name: 'servico_com_profissional', description: 'Quando o paciente escolhe um profissional de um serviço já aberto: devolve o mesmo serviço só com a agenda dele.', parameters: obj({ servico_id: str('servico_id'), profissional: str('nome do profissional como aparece na lista') }, ['servico_id', 'profissional']) },
  { name: 'ver_horarios', description: 'Horários com vaga de um serviço numa unidade. Cada horário vem com horario_id. O atendimento é por ordem de chegada: o horário é a hora em que o atendimento começa naquele período. Sem data: os próximos dias. Com data: só aquele dia.', parameters: obj({ servico_id: str('servico_id'), unidade: str('nome da unidade'), data: str('AAAA-MM-DD (opcional)'), a_partir_de: str('AAAA-MM-DD (opcional)'), turno: { type: 'string', enum: ['manhã', 'tarde'], description: 'opcional' }, profissional: str('opcional: só os horários deste profissional'), tipo_consulta: { type: 'string', enum: ['nova', 'retorno'], description: 'CONSULTA: o que o paciente respondeu à pergunta "consulta nova ou retorno?" (obrigatório em consulta)' } }, ['servico_id', 'unidade']) },
  // 19/11/2026: retorno passou a ser com a equipe; verificar_retorno não é oferecida ao modelo (ver DEFINICOES)
  { name: 'verificar_retorno', description: 'O paciente disse que a consulta é RETORNO: confere no Clinilink a última consulta dele nessa especialidade e prepara o serviço de retorno com o mesmo profissional (devolve servico_id_retorno para ver_horarios). Precisa do paciente identificado antes (buscar_paciente).', parameters: obj({ servico_id: str('servico_id da consulta (de buscar_servico)') }, ['servico_id']) },
  { name: 'buscar_paciente', description: 'Procura o cadastro do paciente: pelo CPF (se ele mandou) ou por nome completo + data de nascimento (procura pelo telefone desta conversa e pelo telefone informado). Só mostre ao paciente o NOME encontrado, nunca outros dados.', parameters: obj({ cpf: str('11 dígitos (opcional)'), nome_completo: str('opcional'), nascimento: str('DD/MM/AAAA (opcional)'), telefone: str('telefone de contato informado pelo paciente, se for diferente deste WhatsApp (ex.: agendamento para outra pessoa, ou o número que ele usava no cadastro)') }) },
  { name: 'agendar', description: 'Grava o agendamento de um horario_id oferecido. Paciente já encontrado: só confirme que é ele. Paciente novo: precisa de nome completo, data de nascimento e sexo (CPF é opcional). O telefone de contato do paciente é obrigatório: peça (para o próprio paciente, ofereça este WhatsApp; para outra pessoa, o telefone dela). Só chame depois de o paciente confirmar o horário E dizer como vai pagar (na recepção ou pix). Pix: só depois de conferir_comprovante confirmar o comprovante.', parameters: obj({ horario_id: str('horario_id escolhido'), nome_completo: str('nome completo do paciente'), nascimento: str('DD/MM/AAAA'), sexo: { type: 'string', enum: ['feminino', 'masculino'] }, cpf: str('CPF do paciente: OBRIGATÓRIO quando o pagamento é pix; opcional nos outros casos'), nome_confirmado: { type: 'boolean', description: 'paciente novo: true só depois de o paciente confirmar o nome completo que vai para o cadastro' }, telefone: str('telefone de contato do PACIENTE, com DDD, que ele informou ou confirmou na conversa (se disse que pode ser este WhatsApp, use o número do WhatsApp desta conversa)'), cadastro_existente: { type: 'string', enum: ['e_o_paciente', 'nao_e_o_paciente'], description: 'resposta do paciente a "Encontrei o cadastro de X. É você?" (só quando a ferramenta pediu essa confirmação)' }, pagamento: { type: 'string', enum: ['recepcao', 'pix', 'link_credito'], description: 'como o PACIENTE disse que vai pagar (pergunte antes; nunca presuma). link_credito = cartão de crédito por link (a equipe envia o link e conclui)' } }, ['horario_id', 'nome_completo', 'nascimento', 'telefone']) },
  { name: 'orcar_exames', description: 'Monta o orçamento de exames (de laboratório ou outros) a partir dos nomes que o paciente escreveu ou que vieram do pedido médico. Devolve cada exame com o valor por unidade.', parameters: obj({ exames: { type: 'array', items: { type: 'string' }, description: 'nomes dos exames' } }, ['exames']) },
  { name: 'ler_pedido_medico', description: 'Lê as fotos e PDFs que o paciente mandou: pedido médico (devolve os exames) ou panfleto/anúncio da própria Clinex (devolve o combo destacado, o valor impresso e o que ele inclui). Use sempre que o paciente mandar foto.', parameters: obj({}) },
  { name: 'agendar_coleta', description: 'Depois do orçamento de exames, prepara o agendamento da coleta de todos os exames do orçamento juntos (devolve um servico_id para ver_horarios).', parameters: obj({}) },
  { name: 'sugerir_exames', description: 'Os exames de laboratório mais procurados e os combos de exames, para quem não sabe quais fazer.', parameters: obj({}) },
  { name: 'combos_do_servico', description: 'Combos que incluem o serviço e saem mais em conta. Só ofereça se fizer sentido, sem empurrar.', parameters: obj({ servico_id: str('servico_id') }, ['servico_id']) },
  { name: 'etapa_do_combo', description: 'Prepara uma etapa de um combo escolhido para agendar (devolve um servico_id para ver_horarios). Agende uma etapa de cada vez.', parameters: obj({ servico_id: str('servico_id do combo'), etapa: { type: 'integer', description: 'número da etapa (1, 2, ...)' } }, ['servico_id', 'etapa']) },
  { name: 'conferir_comprovante', description: 'Confere a última imagem ou PDF enviado como comprovante de pix (chave de destino, valor e status).', parameters: obj({}) },
  { name: 'transferir_para_humano', description: 'Passa a conversa para a equipe. Use para: resultado de exame, remarcar, cancelar, documentos, reclamação, convênio, serviço externo, pedido de falar com atendente, urgência, ou quando você não conseguir resolver. Escreva antes, na sua resposta, uma frase curta avisando o paciente.', parameters: obj({ motivo: str('resumo para a equipe: quem é, o que quer, o que já foi feito'), urgente: { type: 'boolean' } }, ['motivo']) },
  { name: 'encerrar_atendimento', description: 'SÓ quando o paciente se despedir ou disser que não precisa de mais nada ("só isso", "obrigado, tchau"). Nunca por conta própria, nunca logo depois de um agendamento sem o paciente se despedir. Encerra e finaliza o atendimento (escreva a despedida na resposta).', parameters: obj({}) },
];
/** Ferramentas oferecidas ao modelo. verificar_retorno fica de fora desde 19/11/2026 (retorno é agendado pela equipe). */
export const DEFINICOES: Def[] = TODAS_DEFINICOES.filter((d) => d.name !== 'verificar_retorno');

/** REGRA DA CLÍNICA (18/11/2026): retorno vale até 30 dias depois da consulta da especialidade; passou disso, é consulta nova. */
const DIAS_RETORNO = 30;

/** O paciente diz que já pagou (não o pix desta conversa, que é conferido pelo comprovante). Texto sem acento. */
const JA_PAGOU = /\b(ja paguei|eu paguei|havia pago|tinha pago|ja (esta|ta|foi|estava) pag[oa]|ja (esta|ta) quitad[oa]|paguei (o|um|a|pelo|meu) (combo|exame|consulta|pacote))\b/;
/** A última fala do paciente sobre o assunto é "só/somente/apenas o serviço" ou "sem combo" (caso real 25/11: "Somente raio x" e a Amanda agendou como combo). */
function naoQuerCombo(c: Contexto): boolean {
  const SO = /\b(somente|apenas|so)\s+(a |o |um |uma |de |do |da )?(consulta|exame|raio|rx|usg|ultra\w*|hemograma|coleta|sangue|isso|ele|ela|esse|essa|avulso)\b|\bsem (o )?combo\b|\bnao (quero|vou querer)( o)? combo\b/;
  const falas = (c.textoPaciente ?? '').split('\n').reverse();
  const f = falas.find((x) => SO.test(x) || /\bcombo\b/.test(x));
  return Boolean(f && SO.test(f) && !/\b(quero|prefiro|pode ser|vou de|fico com)( o)? combo\b/.test(f));
}
/** A última fala do paciente sobre combo é "quero o combo" (e não "só a consulta", "sem combo"). */
function querCombo(c: Contexto): boolean {
  const falas = (c.textoPaciente ?? '').split('\n').reverse();
  const f = falas.find((x) => /\bcombo\b|\bso (a|o) (consulta|exame|ultra|usg)\b|\bavulso\b/.test(x));
  return Boolean(f && /\bcombo\b/.test(f) && !/\b(sem|nao quero|nao vou querer|dispenso)( o)? combo\b|\bso (a|o) (consulta|exame|ultra|usg)\b|\bavulso\b|\b(inclui|tem|qual|quais|quanto)\b/.test(f));
}

// ------------------------------------------------------------------------------------------------ paciente
/** Telefones para achar o cadastro: o WhatsApp desta conversa e o telefone informado (agendamento para outra pessoa). */
function telefonesDoPaciente(c: Contexto, informado?: unknown): string[] {
  const wa = soTelefone(c.telefone);
  let t = informado ? soTelefone(String(informado)) : '';
  if (/^\d{8,9}$/.test(t)) t = wa.slice(0, 2) + t;
  return [...new Set([wa, t].filter((x) => /^\d{10,11}$/.test(x)))];
}
/** Sem cadastro achado: paciente novo (o usuário NÃO quer a pergunta "você já foi atendido antes?", 18/11: só pedir os dados e consultar). */
const SEM_CADASTRO = 'Paciente novo (não achei cadastro com esse nome, nascimento e telefone): o cadastro é feito no agendamento (confirme o nome e pergunte o sexo). Se ele tinha pedido RETORNO, não existe consulta anterior no cadastro: explique com delicadeza e ofereça consulta nova (com o valor).';

/** RETORNO e o cadastro não apareceu pelo nome, nascimento e telefone: localizar pelo CPF (o paciente já é da clínica). */
const SEM_CADASTRO_RETORNO = 'Se nome, nascimento e telefone não acharem o cadastro: quem pede RETORNO já é paciente e o cadastro pode estar com outro telefone. Peça o CPF para localizar o cadastro ("Pra eu localizar seu cadastro, pode me passar seu CPF?") e chame buscar_paciente com o cpf; sem o CPF à mão, peça o telefone que ela usa no cadastro (buscar_paciente com nome, nascimento e esse telefone). NÃO cadastre de novo. Só se nem assim aparecer, explique com delicadeza que não localizou e passe para a equipe conferir (transferir_para_humano com o nome, o nascimento e o que ela pediu).';
/** A conversa é de RETORNO (o paciente pediu retorno ou a consulta já foi marcada como retorno). */
/** O paciente já disse a unidade (ou respondeu depois de a Amanda perguntar Guamá/Telégrafo)? Regra da clínica (24/11/2026): sem a unidade não se consulta agenda. */
const disseUnidade = (c: Contexto) => /guama|telegraf/.test(comAnterior(c)) || (/guama/.test(c.conversaTexto ?? '') && /telegraf/.test(c.conversaTexto ?? '') && /unidade/.test(c.conversaTexto ?? ''));
const pedindoRetorno = (c: Contexto) => Object.values(c.mem.tipoConsulta ?? {}).includes('retorno') || /\bretorno\b|\bretornar\b/.test((c.textoPaciente ?? '').replace(/nao (e|eh|sou de|quero) (um |o )?retorno/g, ''));

/**
 * Cadastro parecido esperando a resposta a "Encontrei o cadastro de X. É você?": o próprio código lê a resposta do paciente
 * (teste 02/12: ele disse "não, não sou eu" e o modelo buscou de novo e repetiu a pergunta). "Não" = cadastro recusado (pode criar novo);
 * "sim" = usa o cadastro. Também aceita a resposta que o modelo passar em agendar (cadastro_existente).
 */
function resolverCadastroPendente(c: Contexto, resposta?: unknown): void {
  const pend = c.mem.cadastroPendente;
  if (!pend || (c.textoPaciente ?? '').length <= pend.em) return;
  const ult = c.ultimaDoPaciente ?? '';
  const nao = resposta === 'nao_e_o_paciente' || /\bnao\b|outra pessoa|engano/.test(ult);
  const sim = resposta === 'e_o_paciente' || /\b(sim|sou eu|sou|isso|exato|correto|certo|e eu|e ele|e ela|esse mesmo|essa mesma)\b/.test(ult);
  if (nao) { (c.mem.cadastrosRecusados ??= []).push(pend.id); c.mem.cadastroPendente = undefined; if (c.mem.paciente?.id === pend.id) c.mem.paciente = undefined; }
  else if (sim) { c.mem.paciente = { id: pend.id, nome: pend.nome }; c.mem.cadastroPendente = undefined; }
}

// ------------------------------------------------------------------------------------------------ execução
export async function executar(nome: string, args: any, c: Contexto): Promise<unknown> {
  c.saida.usadas.push(nome);
  const f = c.fonte;
  const hoje = ymdDe(c.agora);
  try {
    switch (nome) {
      case 'buscar_servico': {
        const t = norm(String(args.pedido ?? ''));
        if (!t) return { erro: 'pedido vazio' };
        // PEDIU CONSULTA (no pedido ou na última mensagem) e só UMA das opções é consulta: é ela, sem perguntar
        // (caso real 30/11: "consulta com dermatologista" -> listou Consulta x Biópsia, ele disse "Consulta" e ela repetiu a lista)
        const pediuConsulta = /\bconsult/.test(t) || (/\bconsult/.test(norm(c.textoPaciente ?? '')) && !/\b(exame|biops|procedimento|cirurg|ultra|usg)/.test(norm(c.textoPaciente ?? '')));
        const consultaUnica = (ops: { id: string; nome: string }[]) => { const cs = ops.filter((o) => /\bconsult/.test(norm(o.nome))); return cs.length === 1 ? cs[0] : undefined; };
        // resposta curta a uma lista já mostrada ("Consulta"): abre a escolhida, sem buscar de novo
        const resto = t.replace(/\b(quero|queria|a|o|uma|um|consulta|consultar|agendar|marcar|com|de|do|da|so|mesmo|essa|esse)\b/g, '').trim();
        const daLista = pediuConsulta && !resto && c.mem.ultimasOpcoes?.length ? consultaUnica(c.mem.ultimasOpcoes) : undefined;
        let d = daLista ? await f.resolver(daLista.id).catch(() => undefined) : undefined;
        if (!d || !('servico' in d)) d = await f.descobrir(t, true);
        // várias opções, mas só UMA tem todas as palavras do pedido ("cardio 2 teste ergometrico" -> Cardio 2 (Teste Ergométrico)): abre direto
        if (d && 'opcoes' in d) {
          c.mem.ultimasOpcoes = d.opcoes.map((o) => ({ id: o.id, nome: o.nome }));
          // paciente de ANÚNCIO pedindo a consulta: a do anúncio, sem perguntar (teste 01/12: "Endocrinologista por R$200" listou adulto x infantil).
          // Infantil/pediátrica só se o anúncio ou o paciente falar em criança.
          const infantil = (x: string) => /infantil|pediatr|crianca|filh[oa]|bebe/.test(x);
          const anuncioDeConsulta = Boolean(c.mem.anuncio) && (pediuConsulta || /(ista|logo|loga)\b/.test(norm(c.mem.anuncio!.titulo)));
          const doAnuncio = anuncioDeConsulta ? d.opcoes.filter((o) => /\bconsult/.test(norm(o.nome)) && !/retorno/.test(norm(o.nome)) && infantil(norm(o.nome)) === infantil(`${norm(c.mem.anuncio!.titulo)} ${t} ${c.textoPaciente ?? ''}`)) : [];
          const unica = opcaoPeloNome(t, d.opcoes, true) ?? (pediuConsulta ? consultaUnica(d.opcoes) : undefined) ?? (doAnuncio.length === 1 ? doAnuncio[0] : undefined);
          if (unica) { const aberto = await f.resolver(unica.id); if (aberto && 'servico' in aberto) d = aberto; }
        }
        // pediu EXAME de imagem e a busca achou uma CONSULTA: nunca oferecer a consulta no lugar do exame (caso real 20/11, "ultrassom ginecológica")
        if (d && 'servico' in d && d.servico.tipo === 'consulta' && /\b(ultra\w*|usg|ecograf\w*|raio|rx|mamograf\w*|tomograf\w*|resson\w*|doppler)\b/.test(t)) {
          return { resultado: 'nao_encontrado', orientacao: 'O paciente pediu um EXAME de imagem e não achei esse exame com esse nome. Pergunte qual exame exatamente (ex.: transvaginal, pélvica, abdome total, mamas) ou como está no pedido médico. NUNCA ofereça consulta no lugar do exame e nunca diga que o exame é feito na consulta.' };
        }
        // TRAVA DE PREÇO: o paciente pediu 3D/4D e o serviço achado não é 3D/4D (é o exame comum, bem mais barato): nunca cita o valor dele
        // (caso real 02/12: "ultrassom obstétrico 3D" respondido com o valor do USG obstétrico comum, R$ 90 em vez de R$ 280)
        if (d && 'servico' in d && /\b[2-5]d\b/.test(t) && !/\b[2-5]d\b/.test(norm(d.servico.nome))) return { resultado: 'nao_encontrado', orientacao: 'O paciente pediu um exame 3D/4D e o serviço encontrado NÃO é 3D/4D. NÃO diga o valor dele. Diga que vai confirmar o valor e a agenda desse exame com a equipe e chame transferir_para_humano com o que ele pediu.' };
        const res = ofertaDeAnuncio(await servicoParaModelo(await descobertaParaModelo(d, c), c), c);
        if ((res as { resultado?: string } | null)?.resultado === 'nao_encontrado') (c.naoAchados ??= []).push(t);
        return res;
      }
      case 'abrir_servico': {
        let id = String(args.servico_id);
        let d = await f.resolver(id).catch(() => undefined);
        // id que não existe (caso real: a IA inventou "combo:cardio2-teste-ergometrico"): acha pelo nome entre as opções mostradas
        if (!d && c.mem.ultimasOpcoes?.length) {
          const pelaNome = opcaoPeloNome(norm(id.replace(/^combo:/, '').replace(/[-_]+/g, ' ').replace(/(\d)([a-z])|([a-z])(\d)/g, '$1$3 $2$4')), c.mem.ultimasOpcoes, false);
          if (pelaNome) { id = pelaNome.id; d = await f.resolver(id).catch(() => undefined); }
        }
        if (!d) return { erro: 'servico_id inválido: use EXATAMENTE um servico_id devolvido pela busca', opcoes_validas: c.mem.ultimasOpcoes?.map((o) => ({ servico_id: o.id, nome: o.nome })) };
        return ofertaDeAnuncio(await servicoParaModelo(await descobertaParaModelo(d, c), c), c);
      }
      case 'servico_com_profissional': {
        const sv = await acharServico(String(args.servico_id), c);
        if (!sv) return { erro: 'servico_id desconhecido: use buscar_servico' };
        const nomes = [...new Set(sv.unidades.flatMap((u) => u.profissionais ?? []))].filter((n) => !ehTeste(n));
        const alvo = norm(String(args.profissional).replace(/^(dra?\.?|doutora?)\s+/i, ''));
        // palavra por palavra: "Paulo Mergulhão" é "Paulo Abdala Mergulhão" (caso real 23/11)
        const palavras = alvo.split(/\s+/).filter((w) => w.length >= 3);
        const real = nomes.find((n) => norm(n) === alvo) ?? nomes.find((n) => norm(n).includes(alvo) || norm(exibir(n)).includes(alvo)) ?? nomes.find((n) => palavras.length > 0 && palavras.every((w) => norm(n).split(/\s+/).includes(w)));
        if (!real) return { erro: 'esse profissional não atende este serviço', profissionais_do_servico: nomesMedicos(nomes) };
        const com = await f.comProfissional?.(sv, real);
        if (!com) return { erro: 'não consegui abrir a agenda desse profissional' };
        return servicoParaModelo({ resultado: 'servico', ...(await resumoServico(com, c)) }, c);
      }
      case 'ver_horarios': {
        const sv = await acharServico(String(args.servico_id), c);
        if (!sv) return { erro: 'servico_id desconhecido: use buscar_servico' };
        // o COMBO inteiro não tem agenda própria: os horários são de cada etapa (caso real de teste 18/11: "sem agenda" no combo virou "não temos vaga" ao paciente)
        // REGRA DA CLÍNICA (18/11/2026): toda consulta pergunta se é consulta nova ou retorno; retorno é conferido no Clinilink antes dos horários
        if (sv.retorno) return { erro: 'é RETORNO: o agendamento do retorno é com a EQUIPE (regra da clínica, 19/11). NÃO procure cadastro, NÃO confira consulta anterior, NÃO mostre horários nem valor. Avise numa frase que a equipe vai agendar o retorno e chame transferir_para_humano com o resumo (especialidade, profissional se ele disse, nome e nascimento se já informou).' };
        if (ehConsultaAvulsa(sv, c.mem, String(args.servico_id))) {
          const tipo = tipoDaConsulta(sv, c, true);
          if (!tipo) return { erro: `CONSULTA: antes de mostrar horários, pergunte exatamente "${PERGUNTA_TIPO}" (pode ir junto com o que falta). Não mostre horários nesta resposta.` };
          if (tipo === 'retorno') return { erro: 'é RETORNO: o agendamento do retorno é com a EQUIPE (regra da clínica, 19/11). NÃO procure cadastro, NÃO confira consulta anterior, NÃO mostre horários nem valor. Avise numa frase que a equipe vai agendar o retorno e chame transferir_para_humano com o resumo (especialidade, profissional se ele disse, nome e nascimento se já informou).' };
        }
        if (sv.pacote) return { erro: 'este servico_id é o COMBO inteiro: os horários são por etapa. Chame etapa_do_combo (este servico_id, etapa 1 ou a próxima que falta) e use em ver_horarios o servico_id que ela devolver. NÃO diga ao paciente que não há vaga.' };
        // paciente de ANÚNCIO: os horários vão por unidade (cada horário diz a unidade), sem a pergunta antes
        if (sv.unidades.length > 1 && !disseUnidade(c) && !c.mem.anuncio) return { erro: 'o paciente ainda NÃO informou a unidade (regra da clínica: sem a unidade não se consulta agenda). Pergunte agora com a frase da regra UNIDADE PRIMEIRO ("...*Guamá* ou *Telégrafo*?", numa frase só, sem lista). Não mostre horários nesta resposta.' };
        const un = acharUnidade(sv, args.unidade);
        if (!un) return { erro: 'unidade sem agenda para este serviço', unidades_com_agenda: sv.unidades.map((u) => u.nome) };
        // REGRA DA CLÍNICA (19/11/2026): feriado nacional a clínica não funciona (mesmo que a agenda do Clinilink tenha vaga aberta)
        if (args.data && feriadoEm(String(args.data))) return { horarios: [], feriado: feriadoEm(String(args.data)), orientacao: `${dataFalada(String(args.data), hoje)} é feriado nacional (${feriadoEm(String(args.data))}): a clínica não funciona nesse dia. Diga isso ao paciente e ofereça os próximos dias de atendimento (chame ver_horarios com a_partir_de no dia seguinte).` };
        const de = args.data ? String(args.data) : args.a_partir_de && String(args.a_partir_de) > hoje ? String(args.a_partir_de) : hoje;
        const ate = args.data ? String(args.data) : somaDias(de, JANELA_PERTO);
        const buscar = async (a: string, b: string) => (f.horariosPorProfissional ? await f.horariosPorProfissional(sv, un, a, b) : await f.proximas(sv, un, a, 12))
          .filter((s) => !jaPassou(s, c.agora) && !feriadoEm(s.ymd) && !ehTeste(s.profissionalBruto) && !ehTeste(s.profissional));
        let lista = await buscar(de, ate);
        // nada que sirva nos primeiros 21 dias: procura até 45 (agenda de especialista costuma abrir só no mês seguinte)
        const serve = (s: Slot) => respeitaSetor(sv, un.nome, s) && (!args.turno || s.turno === args.turno);
        if (!args.data && f.horariosPorProfissional && !lista.some(serve)) lista = [...lista, ...(await buscar(somaDias(de, JANELA_PERTO + 1), somaDias(de, JANELA_LONGE)))];
        // REGRA DA CLÍNICA: coleta / ECG / raio-X só de manhã em certas unidades (limiteDoSetor)
        const limSetor = limiteDoSetor(sv, un.nome, de);
        const antesSetor = lista.length;
        lista = lista.filter((s) => respeitaSetor(sv, un.nome, s));
        const cortouTarde = antesSetor > lista.length;
        if (args.turno === 'tarde' && limSetor) return { horarios: [], regra_do_setor: `${sv.frase} no ${un.nome} é SÓ DE MANHÃ (começa até ${horaFalada(limSetor)}), regra da clínica.`, orientacao: 'NÃO diga "sem vaga": diga que esse serviço nessa unidade é feito só de manhã e ofereça os horários da manhã (chame ver_horarios sem turno).' };
        if (args.turno) lista = lista.filter((s) => s.turno === args.turno);
        const soCom = c.mem.etapas?.[String(args.servico_id)]?.medicos;
        if (soCom?.length) { const ok = new Set(soCom.map((x) => norm(x))); const filtrada = lista.filter((s) => s.profissional && ok.has(norm(s.profissional))); if (filtrada.length) lista = filtrada; }
        if (args.profissional) { const p = norm(String(args.profissional).replace(/^(dra?\.?|doutora?)\s+/i, '')); lista = lista.filter((s) => s.profissional && (norm(s.profissional).includes(p) || norm(exibir(s.profissional)).includes(p))); }
        // pedido de OUTRAS datas (a_partir_de): não repete o que já foi oferecido para este serviço
        if (args.a_partir_de) { const ja = new Set(Object.values(c.mem.slots).filter((g) => g.servicoId === String(args.servico_id)).map((g) => `${g.slot.ymd}|${g.slot.turno}|${g.slot.profissionalId ?? g.slot.profissional ?? ''}`)); lista = lista.filter((x) => !ja.has(`${x.ymd}|${x.turno}|${x.profissionalId ?? x.profissional ?? ''}`)); }
        const total = lista.length;
        // REGRA DA CLÍNICA (16/11/2026): só os 3 horários mais próximos; outras datas só quando o paciente pedir
        lista = lista.slice(0, 3);
        await prepararGeneros(lista.map((s) => s.profissional));
        if (lista.length === 0) return { horarios: [], orientacao: args.data ? 'Sem vaga nesse dia. Ofereça os próximos dias (chame ver_horarios sem data).' : 'Sem vaga nos próximos 45 dias nesta unidade. Ofereça outra unidade ou passar para a equipe.' };
        return {
          servico: sv.frase, unidade: un.nome, total_encontrado: total,
          horarios: lista.map((s) => {
            const id = `H${c.mem.proxSlot++}`;
            c.mem.slots[id] = { servicoId: String(args.servico_id), unidade: un.nome, slot: s };
            return { horario_id: id, dia: dataFalada(s.ymd, hoje), data: s.ymd, periodo: s.turno, a_partir_das: horaFalada(s.inicio), profissional: s.profissional ? exibir(s.profissional) : undefined };
          }),
          ...(sv.preparo ? { preparo_cadastrado: sv.preparo, orientacao_preparo: 'Este serviço tem preparo cadastrado: informe o preparo ao paciente (resumido, em linhas curtas) junto com os horários. Ele também vai completo na confirmação.' } : {}),
          // REGRA DA CLÍNICA (27/11/2026): não dizer "ainda tem vaga até umas Xh" (o paciente entende como horário marcado e a vaga muda a toda hora)
          ...(lista.some((s) => s.ymd === hoje) ? { hoje: 'Horário de HOJE: o atendimento é por ordem de chegada, a partir do horário da agenda. Diga só "hoje, a partir das Xh, por ordem de chegada". NUNCA diga até que horas tem vaga ("ainda tem vaga até umas...").' } : {}),
          ...(limSetor || cortouTarde ? { regra_do_setor: `Este serviço nesta unidade é SÓ DE MANHÃ (começa até ${horaFalada(limSetor ?? '11:00')}): regra da clínica. Se o paciente pedir tarde, explique isso e ofereça a manhã. Nunca ofereça tarde.` } : {}),
          lembrete: 'Mostre só estes horários (no máximo 3). Atendimento por ordem de chegada: diga "a partir das Xh". Não invente horários fora desta lista. Se o paciente pedir outras datas ou outro dia, chame ver_horarios de novo com a_partir_de (ou data, se ele disser o dia).',
        };
      }
      case 'verificar_retorno': {
        const sv = await acharServico(String(args.servico_id), c);
        if (!sv) return { erro: 'servico_id desconhecido: use buscar_servico' };
        if (sv.tipo !== 'consulta') return { erro: 'retorno é só de consulta' };
        if (!f.ultimaConsulta || !f.retornoDe) return { erro: 'não consigo conferir o retorno agora: transfira para a equipe' };
        const pid = c.mem.paciente?.id;
        if (!pid) return { erro: `para conferir o retorno preciso achar o cadastro do paciente: peça nome completo e data de nascimento e chame buscar_paciente. ${SEM_CADASTRO_RETORNO}` };
        (c.mem.tipoConsulta ??= {})[sv.id] = 'retorno';
        const ult = await f.ultimaConsulta(sv, pid, DIAS_RETORNO).catch(() => undefined);
        if (ult === undefined) return { erro: 'não consegui consultar o histórico agora: transfira para a equipe conferir o retorno (transferir_para_humano com o resumo)' };
        if (!ult) return { encontrado: false, orientacao: `No sistema não aparece consulta de ${sv.nome} deste paciente nos últimos ${DIAS_RETORNO} dias. Explique com delicadeza e ofereça agendar como consulta nova (com o valor). Se ele insistir que é retorno, transfira para a equipe conferir (transferir_para_humano com a especialidade e o que ele disse).` };
        const ultima = { data: ult.ymd.split('-').reverse().join('/'), profissional: ult.profissional ? exibir(ult.profissional.nome) : undefined, unidade: ult.unidade };
        const rs = await f.retornoDe(sv, ult.profissional).catch(() => undefined);
        if (!rs) return { encontrado: true, ultima_consulta: ultima, orientacao: 'Achei a consulta anterior, mas o retorno não tem agenda aberta com esse profissional agora: avise o paciente e transfira para a equipe agendar o retorno (transferir_para_humano com a especialidade, o profissional e a data da última consulta).' };
        c.mem.servicos[rs.id] = rs;
        (c.mem.retornos ??= {})[rs.id] = { base: sv.id, ultima: ult.ymd, profissional: ult.profissional?.nome };
        return { encontrado: true, ultima_consulta: ultima, servico_id_retorno: rs.id, unidades_com_agenda: rs.unidades.map((u) => u.nome), orientacao: 'É RETORNO, sem custo. Diga que encontrou a consulta (data e profissional) e chame ver_horarios com o servico_id_retorno (agenda do mesmo profissional). No retorno NÃO cite valor e NÃO pergunte forma de pagamento.' };
      }
      case 'buscar_paciente': {
        resolverCadastroPendente(c);
        if (c.mem.cadastroPendente) return { aguardando: true, orientacao: `Ainda falta o paciente responder se é ele: pergunte "Encontrei o cadastro de ${c.mem.cadastroPendente.nome}. É você?" e espere.` };
        if (c.mem.paciente?.id && args.nome_completo && mesmoCadastro(c.mem.paciente, String(args.nome_completo), isoNascimento(args.nascimento))) return { encontrado: true, nome: c.mem.paciente.nome, orientacao: 'Este cadastro já foi confirmado nesta conversa: use-o no agendar (não pergunte de novo).' };
        const cpf = String(args.cpf ?? '').replace(/\D/g, '');
        if (cpf) {
          if (!cpfValido(cpf)) return { erro: 'CPF inválido: peça para conferir os números' };
          const p = await f.paciente(cpf);
          if (p) { c.mem.paciente = { id: p.id, nome: p.nome, nascimento: p.nascimento }; return { encontrado: true, nome: p.nome, orientacao: 'Pergunte se é esse o paciente (mostre só o nome). Se for, use ESTE cadastro no agendar (não cadastre de novo).' }; }
          c.mem.buscouSemAchar = true;
          return { encontrado: false, orientacao: 'Sem cadastro com esse CPF: siga com nome completo, nascimento e sexo para cadastrar.' };
        }
        if (args.nome_completo && args.nascimento && f.pacientePorDados) {
          const nascIso = isoNascimento(args.nascimento);
          if (!nascIso) return { erro: 'data de nascimento inválida: peça para conferir (dia/mês/ano)' };
          const p = await f.pacientePorDados({ nome: String(args.nome_completo), nascimento: nascIso, telefones: telefonesDoPaciente(c, args.telefone) });
          // REGRA DO USUÁRIO (02/12/2026): mesmo telefone + mesmo nascimento + nome parecido = é ele, usa direto; só nome parecido + nascimento = o paciente confirma
          if (p?.id && p.porTelefone) { c.mem.paciente = { id: p.id, nome: p.nome, nascimento: nascIso }; return { encontrado: true, nome: p.nome, mesmo_telefone: true, orientacao: 'Cadastro encontrado com o MESMO telefone, nome e nascimento: é este paciente. Use este cadastro no agendar, sem perguntar se é ele e sem cadastrar de novo.' }; }
          if (p?.id && !(c.mem.cadastrosRecusados ?? []).includes(p.id)) { c.mem.cadastroPendente = { id: p.id, nome: p.nome, em: (c.textoPaciente ?? '').length }; return { encontrado: true, nome: p.nome, precisa_confirmar: true, orientacao: `Achei um cadastro com nome parecido e a mesma data de nascimento, com outro telefone. Pergunte ao paciente: "Encontrei o cadastro de ${p.nome}. É você?" (só o nome, nenhum outro dado). Quando ele responder, chame agendar com cadastro_existente=e_o_paciente (sim) ou nao_e_o_paciente (não; aí é cadastro novo).` }; }
          // RETORNO: quem pede retorno JÁ é paciente; o cadastro pode estar com outro telefone (caso real 19/11, Josiane: nome e nascimento certos,
          // WhatsApp diferente do telefone do cadastro). Pede o CPF para localizar; nunca abre cadastro novo nesse caso.
          c.mem.buscouSemAchar = true;
          if (pedindoRetorno(c)) return { encontrado: false, orientacao: SEM_CADASTRO_RETORNO };
          return { encontrado: false, orientacao: SEM_CADASTRO };
        }
        return { erro: 'mande o CPF, ou nome completo e nascimento' };
      }
      case 'agendar': {
        const g = c.mem.slots[String(args.horario_id)];
        if (!g) return { erro: 'horario_id desconhecido: use ver_horarios e ofereça os horários ao paciente' };
        const sv = await acharServico(g.servicoId, c);
        const un = sv && acharUnidade(sv, g.unidade);
        if (!sv || !un) return { erro: 'serviço ou unidade não encontrados: busque de novo' };
        if (jaPassou(g.slot, c.agora)) return { erro: 'esse horário já passou: ofereça outro' };
        if (!respeitaSetor(sv, un.nome, g.slot)) return { erro: `regra da clínica: ${sv.frase} no ${un.nome} é só de manhã (começa até ${horaFalada(limiteDoSetor(sv, un.nome, g.slot.ymd) ?? '11:00')}). NÃO agende este horário; ofereça um horário da manhã (ver_horarios com turno manhã).` };
        if (feriadoEm(g.slot.ymd)) return { erro: `${dataFalada(g.slot.ymd, hoje)} é feriado nacional (${feriadoEm(g.slot.ymd)}): a clínica não funciona. NÃO agende; ofereça outro dia (ver_horarios).` };
        // JÁ PAGOU (combo, exame...): conferir o pagamento e o que já está agendado é com a equipe (caso real 18/11: "eu havia pago um combo de gastro",
        // a Amanda prometeu manter o valor e criou agendamentos novos). Pix conferido nesta conversa segue normal.
        if (JA_PAGOU.test(c.textoPaciente ?? '') && !c.mem.pix) return { erro: 'o paciente disse que JÁ PAGOU: NÃO agende e NÃO prometa valor nem condição. Avise numa frase que a equipe vai conferir o pagamento e cuidar do agendamento, e chame transferir_para_humano com o resumo (o que ele pagou, quando, e o que quer agendar).' };
        // o contrário: o paciente disse que quer SÓ o serviço (sem combo) e o horário é de etapa de combo
        if ((c.mem.etapas?.[g.servicoId] || (sv.combo && !sv.combo.semCombo) || sv.pacote) && naoQuerCombo(c)) return { erro: 'o paciente disse que quer SÓ o serviço avulso, SEM combo: NÃO agende etapa de combo. Ache o serviço avulso que ele pediu (buscar_servico / abrir_servico) e ofereça os horários dele. Se não tiver certeza, pergunte: "Então fica só o [serviço], sem o combo, certo?"' };
        // COMBO escolhido e horário de serviço AVULSO (caso real 18/11: "quero o combo", ela reaproveitou o horário da consulta avulsa e gravou só a consulta, sem o combo)
        const etapasVistas = Object.values(c.mem.etapas ?? {});
        const comboFechado = etapasVistas.length > 0 && etapasVistas.every((e) => e.feita); // combo todo agendado: agora pode querer outro serviço avulso
        if (!c.mem.etapas?.[g.servicoId] && !comboFechado && querCombo(c)) {
          // o combo pode usar outro procedimento da mesma especialidade ("CONSULTA CLÍNICO GERAL" x "CLINICO GERAL CONSULTA"): compara também pela especialidade
          const combos = Object.values(c.mem.servicos).filter((x) => x.pacote);
          const k = chaveEspecialidade(sv.nomeBruto ?? sv.nome);
          const doCombo = combos.find((x) => x.pacote!.itens.some((i) => i.id === sv.id || chaveEspecialidade(i.nome) === k)) ?? (etapasVistas.length ? combos[0] : undefined);
          if (doCombo) return { erro: `o paciente escolheu o COMBO ${doCombo.pacote!.rotulo}: este horário é do serviço AVULSO e não entra no combo. Chame etapa_do_combo (servico_id ${doCombo.id}, etapa 1 ou a próxima que falta) e ver_horarios com o servico_id da etapa; ofereça esses horários. Se o paciente quiser só o serviço avulso, sem o combo, confirme com ele antes.` };
          // o combo nem foi aberto (caso real do Ronaldo: só tinha sido citado na busca): abrir antes de agendar
          return { erro: `o paciente disse que quer o COMBO, mas este horário é do serviço AVULSO (${sv.nome}) e não entra no combo. Abra o combo (combos_do_servico com servico_id ${sv.id}, ou buscar_servico com o nome do combo), chame etapa_do_combo e ver_horarios com o servico_id da etapa e ofereça esses horários. Se ele quiser só o serviço avulso, sem o combo, confirme com ele antes.` };
        }
        if (c.mem.agendados.some((a) => a.servicoId === sv.id && a.ymd === g.slot.ymd)) return { erro: 'já agendado nesta conversa (não agende de novo)' };
        // etapa de combo já agendada (em qualquer dia) não é agendada de novo (teste 18/11: a etapa 2 do Feminino 1 saiu reservada 2x em dias diferentes)
        if (c.mem.etapas?.[g.servicoId]?.feita) return { erro: 'esta etapa do combo já foi agendada nesta conversa: NÃO agende de novo. Se o paciente quer trocar o horário, transfira para a equipe.' };
        if (!f.reservar) return { erro: 'agendamento indisponível: transfira para a equipe' };
        // HORÁRIO COMERCIAL: a forma de pagamento é perguntada DEPOIS de agendar (e a equipe assume); as regras de pagamento abaixo valem fora do horário
        const comercial = Boolean(c.modoComercial);
        if (!comercial && !sv.retorno) {
        // REGRA DA CLÍNICA: pagamento por pix só reserva DEPOIS do comprovante conferido
        // REGRA DA CLÍNICA: pix exige o CPF do paciente (dinheiro/recepção não exige)
        if (args.pagamento === 'pix' && !cpfValido(String(args.cpf ?? '').replace(/\D/g, ''))) return { erro: 'PIX exige o CPF do paciente (11 dígitos, válido): peça o CPF. NÃO agende antes.' };
        if (args.pagamento === 'pix' && !c.mem.pix) {
          return { erro: `PIX: ainda não há comprovante conferido. NÃO agende. Passe a chave pix (${env.pixKey}) e o valor, peça o comprovante e, quando ele mandar a imagem, chame conferir_comprovante. Só depois chame agendar.` };
        }
        // forma de pagamento é pergunta obrigatória (caso real: agendou sem perguntar); o código não presume "recepção"
        // cartão de crédito por LINK: regra da clínica, a equipe envia o link e conclui o agendamento (a IA não grava)
        if (args.pagamento === 'link_credito') {
          c.saida.handoff = { motivo: `Pagamento por LINK DE CRÉDITO: enviar o link e concluir o agendamento. Escolhido: ${sv.frase} no ${un.nome}, ${dataFalada(g.slot.ymd, hoje)}, ${g.slot.turno} a partir das ${g.slot.inicio}${g.slot.profissional ? `, com ${g.slot.profissional}` : ''}. Paciente: ${String(args.nome_completo ?? '')}, nascimento ${String(args.nascimento ?? '')}${args.telefone ? `, tel. ${String(args.telefone)}` : ''}.` };
          return { ok: true, transferido: true, orientacao: 'NÃO agendado por você: pagamento por link de crédito é com a equipe, que vai enviar o link e concluir o agendamento. Avise o paciente numa frase curta.' };
        }
        if (args.pagamento !== 'recepcao' && args.pagamento !== 'pix') return { erro: 'falta a forma de pagamento: pergunte "Qual a sua forma de pagamento?" (sem listar opções). NÃO agende antes da resposta.' };
        }
        // caso real: "Jéssica monteiro nascimento" virou o nome do cadastro (a palavra era o rótulo do dado que ela pediu)
        const nomeCompleto = String(args.nome_completo ?? '').trim().replace(/\s+/g, ' ').replace(/(\s+(nascimento|data( de nascimento)?|nasc|cpf|telefone|celular|sexo|nome( completo)?|feminino|masculino))+$/i, '').replace(/^(nome( completo)?|paciente)\s*:?\s+/i, '').trim();
        const nasc = isoNascimento(args.nascimento) ?? '';
        // TRAVA DE CADASTRO DUPLICADO: cadastro parecido esperando o paciente dizer se é ele
        resolverCadastroPendente(c, args.cadastro_existente);
        const pend = c.mem.cadastroPendente;
        if (pend) {
          return { erro: `NÃO agende ainda: pergunte ao paciente "Encontrei o cadastro de ${pend.nome}. É você?" e espere a resposta. Depois chame agendar com cadastro_existente=e_o_paciente (sim) ou nao_e_o_paciente (não).` };
        }
        const conhecido = c.mem.paciente?.id && mesmoCadastro(c.mem.paciente, nomeCompleto, nasc || undefined) ? c.mem.paciente : undefined;
        if (!conhecido) {
          if (nomeCompleto.split(' ').length < 2) return { erro: 'preciso do nome completo (nome e sobrenome)' };
          if (!nasc) return { erro: 'data de nascimento inválida: peça para o paciente conferir (dia/mês/ano)' };
          // paciente pode já existir pelo telefone + nome + nascimento (procura ANTES de pensar em cadastro novo)
          const achado = f.pacientePorDados ? await f.pacientePorDados({ nome: nomeCompleto, nascimento: nasc, telefones: telefonesDoPaciente(c, args.telefone) }).catch(() => null) : null;
          const recusado = Boolean(achado?.id && (c.mem.cadastrosRecusados ?? []).includes(achado.id));
          if (!achado || recusado) c.mem.buscouSemAchar = true;
          if (achado?.id && !recusado && !achado.porTelefone) {
            // nome parecido + mesmo nascimento com OUTRO telefone: o paciente confirma antes (regra do usuário, 02/12/2026)
            c.mem.cadastroPendente = { id: achado.id, nome: achado.nome, em: (c.textoPaciente ?? '').length };
            return { erro: `NÃO agende ainda: achei um cadastro com nome parecido e a mesma data de nascimento. Pergunte ao paciente "Encontrei o cadastro de ${achado.nome}. É você?" (só o nome) e espere a resposta. Depois chame agendar com cadastro_existente=e_o_paciente (sim) ou nao_e_o_paciente (não).` };
          }
          if (achado && !recusado) c.mem.paciente = { id: achado.id, nome: achado.nome, nascimento: nasc };
          else {
            if (args.nome_confirmado !== true) return { erro: `paciente NOVO: antes de cadastrar, confirme o nome com o paciente ("Vou cadastrar como ${nomeCompleto}, está certo?"). Só chame agendar de novo com nome_confirmado=true depois que ele confirmar.` };
            if (!args.sexo) return { erro: 'preciso do sexo do paciente (feminino ou masculino) para o cadastro: pergunte com respeito' };
          }
        }
        const pac = conhecido ?? (c.mem.paciente?.id && mesmoCadastro(c.mem.paciente, nomeCompleto, nasc || undefined) ? c.mem.paciente : undefined);
        const cpf = String(args.cpf ?? '').replace(/\D/g, '');
        // telefone de contato: o informado (agendamento para outra pessoa) ou o WhatsApp desta conversa; sempre DDD + número, sem o 55
        // telefone de contato do paciente: obrigatório e confirmado na conversa (regra da clínica); sempre DDD + número, sem o 55
        let telInformado = args.telefone ? soTelefone(String(args.telefone)) : '';
        if (!telInformado) return { erro: 'falta o telefone de contato do paciente: peça (para o próprio paciente, pergunte se pode ser este WhatsApp; para outra pessoa, o telefone dela). NÃO agende antes.' };
        // sem DDD ("98596-3941"): usa o DDD do WhatsApp desta conversa, sem pedir de novo ao paciente (caso real: ela pediu o DDD de volta)
        if (/^\d{8,9}$/.test(telInformado)) telInformado = soTelefone(c.telefone).slice(0, 2) + telInformado;
        if (!/^\d{10,11}$/.test(telInformado)) return { erro: 'telefone incompleto: peça o número de novo (com DDD, ex.: 91 98888-7777)' };
        const telefone = telInformado;
        const r = await f.reservar({
          servico: sv, unidade: un, slot: g.slot, cpf: cpf && cpfValido(cpf) ? cpf : undefined,
          pacienteId: pac?.id,
          cadastro: pac?.id ? undefined : { nome: nomeCompleto, nascimento: nasc, sexo: args.sexo, telefone },
          observacao: ['Agendado pela Amanda (IA) via WhatsApp', sv.retorno ? `RETORNO (sem custo) da consulta de ${(c.mem.retornos?.[sv.id]?.ultima ?? '').split('-').reverse().join('/')}${c.mem.retornos?.[sv.id]?.profissional ? ` com ${c.mem.retornos[sv.id].profissional}` : ''}, conferido pela Amanda` : comercial ? 'Forma de pagamento: a combinar com a equipe' : args.pagamento === 'pix' ? `Pago por pix${c.mem.pix?.valor ? ` (R$ ${c.mem.pix.valor.toFixed(2).replace('.', ',')})` : ''}, comprovante recebido no WhatsApp` : 'Pagamento na recepção'].join('. '),
          comboId: sv.combo?.id ?? c.mem.etapas?.[g.servicoId]?.combo,
          orcamento: c.mem.orcamentosCombo?.[sv.combo?.id ?? c.mem.etapas?.[g.servicoId]?.combo ?? ''],
          telefonesBusca: telefonesDoPaciente(c, args.telefone), cadastrosRecusados: c.mem.cadastrosRecusados,
        });
        if (r.ok && r.orcamento) (c.mem.orcamentosCombo ??= {})[r.orcamento.comboId] = r.orcamento;
        if (!r.ok) {
          evt('erro', { mensagem: `IA agendar: ${r.codigo} ${r.motivo}`.slice(0, 200) });
          // TRAVA DE CADASTRO DUPLICADO (última conferência antes de cadastrar): cadastro parecido -> o paciente confirma; sem conseguir conferir -> equipe
          if (r.codigo === 'CONFIRMAR_CADASTRO' && r.candidato) {
            c.mem.cadastroPendente = { ...r.candidato, em: (c.textoPaciente ?? '').length };
            return { erro: `NÃO agendado ainda: já existe um cadastro com a mesma data de nascimento e nome parecido. Pergunte ao paciente "Encontrei o cadastro de ${r.candidato.nome}. É você?" (só o nome) e espere a resposta. Depois chame agendar de novo com cadastro_existente=e_o_paciente (sim) ou nao_e_o_paciente (não).` };
          }
          if (r.codigo === 'CONFERIR_CADASTRO') {
            c.saida.handoff = { motivo: `Agendamento NÃO gravado: antes de cadastrar paciente novo a Amanda não conseguiu conferir se ele já tem cadastro (${r.motivo}). Conferir o cadastro de ${nomeCompleto} (nasc. ${String(args.nascimento ?? '')}) e agendar: ${sv.frase} no ${un.nome}, ${dataFalada(g.slot.ymd, hoje)}, ${g.slot.turno} a partir das ${g.slot.inicio}${g.slot.profissional ? `, com ${g.slot.profissional}` : ''}.` };
            return { erro: 'não consegui conferir o cadastro agora; a equipe vai finalizar o agendamento. Avise o paciente numa frase curta (sem dizer que ficou agendado).' };
          }
          if (r.incerto) { c.saida.handoff = { motivo: `ATENÇÃO: a reserva pode ou não ter sido gravada (${r.codigo}). Conferir no Clinilink: ${sv.frase} no ${un.nome}, ${g.slot.ymd} ${g.slot.turno}, paciente ${nomeCompleto}.` }; return { erro: 'não deu para confirmar a gravação; a equipe vai conferir. Avise o paciente.' }; }
          if (r.codigo === 'SERVICO_DUPLICADO_NO_DIA') return { erro: 'o paciente já tem este serviço agendado neste dia. Explique e pergunte se quer outro dia.' };
          if (r.codigo === 'SEM_VAGA_AGORA' || r.codigo === 'HORARIO_OCUPADO') return { erro: 'a vaga acabou de ser preenchida: ofereça outro horário (ver_horarios).' };
          return { erro: `o sistema recusou (${r.codigo}: ${r.motivo.slice(0, 120)}). Se for um dado do paciente, peça para conferir; senão, passe para a equipe.` };
        }
        const quem = pac?.nome ?? nomeCompleto;
        c.mem.paciente = { id: r.pacienteId ?? pac?.id, nome: quem, nascimento: nasc || pac?.nascimento };
        c.mem.agendados.push({ servicoId: sv.id, ymd: g.slot.ymd, resumo: `${sv.frase} no ${un.nome}, ${dataFalada(g.slot.ymd, hoje)}, ${g.slot.turno}` });
        await prepararGeneros([r.profissional]);
        const pagoPix = !comercial && args.pagamento === 'pix' ? c.mem.pix?.valor : undefined;
        if (!comercial && args.pagamento === 'pix') c.mem.pix = undefined; // um comprovante vale para UM agendamento
        // pago por pix: gera a O.S. no Clinilink na hora (regra da clínica); falha não desfaz o agendamento, fica registrada para a equipe
        if (!comercial && args.pagamento === 'pix' && r.agendamentoId && f.gerarOS) {
          const os = await f.gerarOS(r.agendamentoId).catch((e) => ({ ok: false as const, erro: (e as Error).message }));
          if (os.ok) evt('ignorado', { motivo: `IA: O.S. gerada para o agendamento pago por pix${'id' in os && os.id ? ` (${os.id})` : ''}` });
          else evt('erro', { mensagem: `IA: agendamento pago por pix, mas a O.S. não foi gerada: ${'erro' in os ? os.erro : ''}` });
        }
        const etapaCombo = c.mem.etapas?.[g.servicoId];
        if (etapaCombo) etapaCombo.feita = true;
        let proxima = '';
        if (etapaCombo) {
          const pac = c.mem.servicos[etapaCombo.comboServicoId]?.pacote;
          const plano = pac ? c.mem.planos?.[pac.id] : undefined;
          const feitas = new Set(Object.values(c.mem.etapas ?? {}).filter((e) => e.combo === etapaCombo.combo && e.feita).map((e) => e.etapa));
          const pend = plano && pac ? plano.etapas.map((ids, i) => ({ n: i + 1, nome: ids.map((id) => pac.itens.find((x) => x.id === id)?.curto ?? '').filter(Boolean).join(' + ') })).filter((e) => !feitas.has(e.n)) : [];
          proxima = pend.length ? `Agora falta agendar ${pend.length > 1 ? `as outras etapas do combo: ${pend.map((e) => `*${e.nome}*`).join(', ')}` : `a última etapa do combo: *${pend[0].nome}*`}. Vamos ver os horários da próxima (*${pend[0].nome}*)?` : `Pronto, todas as etapas do combo ${etapaCombo.comboRotulo} estão agendadas!`;
        }
        const confirmacao = (mensagemConfirmacao({ ...(etapaCombo ? { rotuloValor: 'Valor no combo', sufixoProcedimento: `(COMBO ${etapaCombo.comboRotulo.toLocaleUpperCase('pt-BR')} - etapa ${etapaCombo.etapa} de ${etapaCombo.de})` } : {}), paciente: quem, novoCadastro: r.cadastrou, servico: sv, unidade: un, ymd: g.slot.ymd, hora: r.hora, profissionalBruto: r.profissionalBruto ?? g.slot.profissionalBruto, valor: etapaCombo?.valor ?? un.precoPix, pagoPix, primeiroNome: quem.split(' ')[0], linhas: r.linhas, extra: r.extra }));
        // HORÁRIO COMERCIAL: a confirmação NÃO vai ao paciente; vira nota interna para o operador. Depois: próxima etapa do combo, ou
        // a pergunta da forma de pagamento e a passagem para a equipe (montadas em atender.ts)
        if (comercial) {
          (c.saida.notas ??= []).push(`📋 ${sv.retorno ? 'Confirmação do RETORNO agendado pela Amanda (sem custo; consulta anterior conferida no Clinilink). Enviar ao paciente' : 'Confirmação do agendamento feito pela Amanda (enviar ao paciente depois de combinar a forma de pagamento)'}:\n\n${confirmacao.replace(/\n\nSe puder, chega cedinho[\s\S]*$/, '')}`);
          const pendente = proxima && !/todas as etapas/.test(proxima) ? proxima : undefined;
          c.saida.agendouComercial = { proxima: pendente, primeiroNome: quem.split(' ')[0], retorno: sv.retorno };
          return { ok: true, orientacao: pendente ? 'Agendado. NÃO mande confirmação nem dados e NÃO diga que está reservado. O sistema já oferece a próxima etapa do combo: não escreva nada.' : 'Agendado. Se o paciente aceitou agendar OUTRO serviço junto nesta conversa (ex.: consulta + colposcopia) e ele ainda não foi agendado, agende AGORA, antes de terminar a resposta: ver_horarios do outro serviço (mesma unidade e dia que ele aceitou) e agendar com os mesmos dados do paciente (nome_confirmado=true). Sem vaga para ele: não agende (a equipe resolve). Depois: NÃO mande confirmação nem dados e NÃO pergunte nada: o sistema pergunta a forma de pagamento e passa para a equipe. Não escreva nada.' };
        }
        // combo: o fecho genérico ("quer agendar mais algum exame?") vira a próxima etapa (caso real: agendou só a consulta do Feminino 1 e parou)
        c.saida.confirmacoes.push(proxima ? confirmacao.replace(/Quer aproveitar e agendar mais algum exame ou consulta\?/, proxima) : confirmacao);
        return { ok: true, orientacao: 'Agendado. A mensagem oficial de confirmação (com todos os dados) é enviada automaticamente logo depois da sua resposta: NÃO repita os dados. Escreva no máximo uma frase curta (ou nada) e, se for pix, a chave pix.' + '' };
      }
      case 'orcar_exames': {
        const nomes: string[] = Array.isArray(args.exames) ? args.exames.map(String).filter(Boolean) : [];
        if (!nomes.length || !f.casarExames) return { erro: 'sem exames' };
        // REGRA DA CLÍNICA: pedido de orçamento é com o atendimento principal (a IA não monta nem passa os valores)
        // pedido de orçamento: ela informa os valores da tabela (relatório de 12/11); parcelamento/link e orçamento formal vão para a equipe
        const r = await f.casarExames(nomes, escolherExames);
        const ant = c.mem.orcamento?.itens ?? [];
        const itens = [...ant, ...r.itens.filter((i) => !ant.some((a) => a.id === i.id))];
        c.mem.orcamento = { itens };
        const unidades = [...new Set(itens.flatMap((i) => Object.keys(i.precos)))];
        const dica = f.dicaDeCombo ? await f.dicaDeCombo(itens, itens.reduce((s, i) => s + (Object.values(i.precos)[0] ?? 0), 0)).catch(() => undefined) : undefined;
        return {
          exames: itens.map((i) => ({ pedido_do_paciente: i.pedido, exame: i.nome, valores: Object.fromEntries(Object.entries(i.precos).map(([u, v]) => [u, reais(v)])) })),
          total_por_unidade: Object.fromEntries(unidades.map((u) => [u, reais(itens.reduce((s, i) => s + (i.precos[u] ?? 0), 0))])),
          nao_encontrados: r.naoAchados, externos_com_a_equipe: r.externos, ...(dica ? { dica_de_combo: dica } : {}),
          orientacao: 'Mostre um exame por linha com o valor e o total, com os NOMES. Exame em nao_encontrados ou externo (ex.: tomografia): diga só que não encontrou esse exame na tabela e que a equipe confirma o valor. PROIBIDO sugerir outro exame no lugar: nunca "mas temos X", "pode ser que seja", "talvez seja", "exame relacionado"; nunca troque nem some no total um exame que o paciente não pediu (regra da clínica, 09/12/2026). Depois pergunte se quer agendar a coleta (agendar_coleta) dos exames encontrados. Parcelamento/link e orçamento formal: transferir_para_humano com a lista e os valores no motivo.',
        };
      }
      case 'ler_pedido_medico': {
        // o paciente pode mandar várias fotos (álbum: cada página do pedido numa foto): lê todas e junta os exames, sem repetir
        const lidos = (await c.lerPedidos?.()) ?? [];
        if (!lidos.length) return { erro: 'não há foto de pedido na conversa' };
        // REGRA DA CLÍNICA (18/11/2026): TODA imagem de pedido de exame (impressa, à mão, ilegível ou outra imagem) vai para a equipe,
        // sem a Amanda citar exames nem valores. Só o panfleto/anúncio da própria Clinex continua com ela (abre o combo).
        const soPanfleto = lidos.every((p) => p?.tipo === 'panfleto');
        if (!soPanfleto) {
          const lidosExames = [...new Set(lidos.flatMap((p) => (p && p.tipo === 'pedido' && p.escrita !== 'manuscrita' ? p.exames : [])))];
          const manuscrito = lidos.some((p) => p?.escrita === 'manuscrita');
          c.saida.handoff = { motivo: `Paciente enviou ${lidos.length > 1 ? `${lidos.length} imagens` : 'imagem'} de pedido de exame${manuscrito ? ' (escrito à mão)' : ''}: a equipe confere o pedido e passa o orçamento/agendamento.${lidosExames.length ? ` Leitura automática (conferir): ${lidosExames.slice(0, 30).join(', ')}.` : ''}` };
          c.saida.pedidoNaEquipe = true;
          return { pedido_com_a_equipe: true, orientacao: 'Pedido de exame em imagem é com a equipe: NÃO cite exames nem valores e NÃO chame orcar_exames. Avise numa frase curta que a equipe vai olhar o pedido e já responde por aqui.' };
        }
        // impresso/digitado (pedido, panfleto): ela lê e informa os valores do Clinilink; depois a equipe monta o orçamento
        if (lidos.some((p) => p?.tipo === 'pedido' || p?.tipo === 'panfleto')) c.mem.fotoOrcamento = true;
        // panfleto/anúncio da Clinex (caso real: a paciente mandou o panfleto do Feminino 1 e ela respondeu 4 vezes que não conseguia ler)
        const panfleto = lidos.find((p): p is PedidoLido => Boolean(p && p.tipo === 'panfleto'));
        if (panfleto && !lidos.some((p) => p?.tipo === 'pedido')) return { panfleto: true, combo: panfleto.combo, valor_impresso: panfleto.valor, inclui: panfleto.exames, orientacao: panfleto.combo ? `É um panfleto da Clinex com o combo "${panfleto.combo}". Chame buscar_servico com "combo ${panfleto.combo}" para abrir o combo real (valor e agenda vêm do Clinilink; o valor impresso é só referência).` : 'É um panfleto da Clinex: chame buscar_servico com os serviços que ele inclui.' };
        const pedidos = lidos.filter((p): p is PedidoLido => Boolean(p && p.tipo === 'pedido' && p.exames.length));
        const vistos = new Set<string>(); const exames: string[] = [];
        for (const p of pedidos) for (const e of p.exames) { const k = norm(e); if (!vistos.has(k)) { vistos.add(k); exames.push(e); } }
        if (!exames.length) return { erro: lidos.length ? `não consegui ler ${lidos.length > 1 ? 'as fotos' : 'a foto'} do pedido: peça uma foto mais nítida ou os nomes dos exames` : 'não há foto de pedido na conversa' };
        return { fotos_lidas: pedidos.length, fotos_recebidas: lidos.length, exames, incerto: pedidos.some((p) => p.incerto) || pedidos.length < lidos.length, orientacao: `Li ${pedidos.length} de ${lidos.length} foto(s). Agora chame orcar_exames com TODOS esses nomes e mostre os valores; depois disso a equipe monta o orçamento (avise o paciente).` + (pedidos.length < lidos.length ? ' Avise que alguma foto não deu para ler e peça para reenviar essa.' : '') };
      }
      case 'agendar_coleta': {
        const itens = c.mem.orcamento?.itens ?? [];
        if (!itens.length || !f.servicoDeExames) return { erro: 'faça o orçamento antes (orcar_exames)' };
        const sv = await f.servicoDeExames(itens);
        if ('semAgenda' in sv) return { erro: `sem agenda de coleta para: ${sv.semAgenda}. Passe para a equipe.` };
        return { resultado: 'servico', ...(await resumoServico(sv, c)) };
      }
      case 'sugerir_exames': {
        const s = await f.sugestoesDeExames?.();
        if (!s) return { erro: 'indisponível' };
        return { mais_procurados: s.exames.slice(0, 8).map((e) => e.nome), combos: s.combos.slice(0, 5) };
      }
      case 'combos_do_servico': {
        const sv = await acharServico(String(args.servico_id), c);
        if (!sv || !f.combosComServico) return { combos: [] };
        const cs = await Promise.race([f.combosComServico(sv), new Promise<[]>((ok) => setTimeout(() => ok([]), 6000))]);
        return { combos: cs.slice(0, 3).map((x) => ({ servico_id: `combo:${x.id}`, combo: x.rotulo, total: reais(x.total), economia: reais(x.economia), descricao: x.texto })) };
      }
      case 'etapa_do_combo': {
        const sv = await acharServico(String(args.servico_id), c);
        const pac = sv?.pacote;
        if (!pac || !f.etapaDoCombo) return { erro: 'não é um combo (abra com buscar_servico/abrir_servico)' };
        const n = Number(args.etapa) - 1;
        const plano = await planoDoCombo(pac, c);
        const ids = plano.etapas[n];
        if (!ids) return { erro: `o combo tem ${plano.etapas.length} etapas` };
        const itens = ids.map((id) => pac.itens.find((i) => i.id === id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
        const et = await f.etapaDoCombo({ id: pac.id, rotulo: pac.rotulo, total: pac.total }, itens);
        if ('semAgenda' in et) return { erro: `sem agenda para esta etapa (${et.semAgenda}). Siga para a próxima ou passe para a equipe.` };
        // caso real: a etapa de um serviço só ia ao Clinilink como consulta avulsa (R$ 100,00) e a confirmação mostrava o valor do combo inteiro
        const chave = `combo:${pac.id}:etapa${n + 1}`;
        const valorEtapa = itens.reduce((soma, i) => soma + (i.preco ?? 0), 0) || undefined;
        const medicosDaEtapa = plano.medicos[n];
        (c.mem.etapas ??= {})[chave] = { combo: pac.id, comboServicoId: sv!.id, comboRotulo: pac.rotulo, etapa: n + 1, de: plano.etapas.length, rotulo: itens.map((i) => i.nome).join(' + '), valor: valorEtapa, medicos: medicosDaEtapa };
        // etapa juntada (ex.: consulta + eletro + ergométrico): só aparecem os profissionais que fazem TODOS os serviços dela
        const soQuemFaz = medicosDaEtapa?.length ? new Set(medicosDaEtapa.map((x) => norm(x))) : undefined;
        const etFiltrada = soQuemFaz ? { ...et, unidades: et.unidades.map((u) => ({ ...u, profissionais: (u.profissionais ?? []).filter((x) => soQuemFaz.has(norm(x))) })).filter((u) => u.profissionais.length) } : et;
        const r = await resumoServico(etFiltrada.unidades.length ? etFiltrada : et, c, chave);
        return { ...r, resultado: 'servico', etapa: n + 1, de: plano.etapas.length, ...(medicosDaEtapa?.length ? { mesmo_agendamento: `Os serviços desta etapa (${itens.map((i) => i.nome).join(' + ')}) são feitos juntos, no mesmo agendamento, por: ${nomesMedicos(medicosDaEtapa).join(', ')}.` } : {}), preco: valorEtapa ? `Dentro do combo esta etapa sai por ${reais(valorEtapa)} (o combo inteiro: ${pac.total ? reais(pac.total) : 'ver combo'}).` : r.preco, orientacao: 'Agende esta etapa (ver_horarios com este servico_id). Depois de agendada, siga para a próxima etapa até completar o combo.' };
      }
      case 'conferir_comprovante': {
        const cp = await c.lerComprovante?.();
        if (!cp || cp.tipo !== 'comprovante') return { erro: 'a imagem não parece um comprovante de pix' };
        // REGRA DA CLÍNICA: a CHAVE PIX de destino tem de ser lida e tem de ser a da clínica (o nome do recebedor sozinho não basta)
        const chaveLida = String(cp.chave ?? '').trim();
        // a chave da clínica OU o CNPJ da clínica como recebedor (comprovante Stone mostra "CNPJ 22.065.464/0001-32" e não a chave)
        const cnpjLido = String(cp.documento ?? '').replace(/\D/g, '') || chaveLida.replace(/\D/g, '');
        const okCnpj = cnpjLido.length === 14 && env.pixCnpjs.includes(cnpjLido);
        const okChave = chaveDaClinica(chaveLida) || okCnpj;
        const okReceb = okChave;
        const valido = okChave && cp.status !== 'falhou' && cp.status !== 'agendado';
        if (valido) c.mem.pix = { valor: cp.valor ?? undefined, transacao: cp.transacao ?? undefined, em: new Date().toISOString() };
        if (!chaveLida && !okCnpj) return { valor: cp.valor != null ? reais(cp.valor) : 'não legível', chave_lida: null, orientacao: `O comprovante não mostra a chave pix nem o CNPJ da clínica como recebedor. NÃO agende. Peça ao paciente o comprovante completo, em que apareça a chave (${env.pixKey}). Se ele não conseguir, transfira para a equipe conferir.` };
        if (!okChave) return { valor: cp.valor != null ? reais(cp.valor) : 'não legível', chave_lida: chaveLida || cp.documento, chave_confere: false, orientacao: `O recebedor do comprovante (${chaveLida || cp.documento}) não é a chave da clínica (${env.pixKey}). NÃO agende. Avise com gentileza, sem acusar, que o pix parece ter ido para outra chave, e passe a chave certa. Se ele insistir que está certo, transfira para a equipe conferir.` };
        return { valor: cp.valor != null ? reais(cp.valor) : 'não legível', chave_lida: chaveLida, chave_confere: true, recebedor_confere: okReceb, status: cp.status ?? 'desconhecido', orientacao: valido ? 'Comprovante conferido: agora chame agendar com pagamento pix (com os dados do paciente) para reservar.' : !okReceb ? 'O recebedor não parece ser a clínica: peça para conferir, sem acusar. Não agende.' : 'O pix não aparece como concluído (agendado ou falhou): peça o comprovante do pix já feito. Não agende.' };
      }
      case 'transferir_para_humano': {
        c.saida.handoff = { motivo: String(args.motivo ?? 'pedido do paciente'), urgente: Boolean(args.urgente) };
        return { ok: true, orientacao: 'A conversa vai para a equipe depois da sua resposta. Escreva uma frase curta avisando o paciente.' };
      }
      case 'encerrar_atendimento': {
        // o atendimento é FINALIZADO na Inovstar: só com despedida clara do paciente (caso real: encerrou quando ele respondeu "na recepção")
        if (!DESPEDIDA.test(c.ultimaDoPaciente ?? '')) return { erro: 'o paciente não se despediu: NÃO encerre. Responda normalmente o que ele disse.' };
        c.saida.encerrar = true;
        return { ok: true };
      }
      default:
        return { erro: `ferramenta desconhecida: ${nome}` };
    }
  } catch (e) {
    evt('erro', { mensagem: `IA ferramenta ${nome}: ${(e as Error).message}`.slice(0, 200) });
    return { erro: 'falha ao consultar o sistema agora. Tente de novo uma vez; se falhar, passe para a equipe.' };
  }
}
