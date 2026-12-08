import type { AcaoMeta, Config, Decisao, Linha, RegraId, TipoDecisao } from './tipos.js';

/**
 * O cérebro da gestão de tráfego (puro: não lê banco nem chama a Meta). Recebe os números reais e devolve decisões com a evidência.
 * Regra de ouro: só decide com amostra suficiente, e só mexe em verba do que a própria IA criou.
 */

export const REGRAS: { id: RegraId; nome: string; texto: string; unidade: string; padrao: number; min: number; max: number; precisaMeta: boolean }[] = [
  { id: 'sem_resultado', nome: 'Parar o que não agenda', texto: 'Pausa a campanha que gastou N vezes o custo aceito por agendamento e não agendou ninguém.', unidade: 'x o custo aceito', padrao: 2, min: 1, max: 5, precisaMeta: true },
  { id: 'caro', nome: 'Cortar o que está caro', texto: 'Reduz a verba quando o agendamento custa N% acima do aceito (a partir de 3 agendamentos).', unidade: '% acima', padrao: 50, min: 10, max: 200, precisaMeta: true },
  { id: 'escalar', nome: 'Acelerar o que funciona', texto: 'Aumenta a verba quando o agendamento custa N% abaixo do aceito (a partir de 5 agendamentos), respeitando os tetos.', unidade: '% abaixo', padrao: 20, min: 5, max: 80, precisaMeta: true },
  { id: 'cansaco', nome: 'Trocar anúncio cansado', texto: 'Pede anúncio novo quando a mesma pessoa já viu o anúncio N vezes ou mais.', unidade: 'vezes por pessoa', padrao: 3.5, min: 2, max: 8, precisaMeta: true },
  { id: 'atendimento', nome: 'Avisar quando o gargalo é o atendimento', texto: 'Chega conversa mas menos de N% agenda: mais verba só aumentaria o desperdício.', unidade: '% de agendamento', padrao: 10, min: 2, max: 40, precisaMeta: false },
  { id: 'destaque', nome: 'Achar os anúncios campeões', texto: 'Destaca o anúncio que agenda N vezes a média dos outros.', unidade: 'x a média', padrao: 1.5, min: 1.1, max: 4, precisaMeta: false },
  { id: 'demanda', nome: 'Descobrir o que anunciar', texto: 'Sugere campanha para o que N pessoas ou mais procuraram no WhatsApp e ainda não tem anúncio.', unidade: 'procuras em 30 dias', padrao: 15, min: 3, max: 200, precisaMeta: false },
];

export const MIN_PESSOAS = 20;
/** depois de mexer na verba, a Meta reaprende: a IA espera antes de mexer de novo */
export const DIAS_ENTRE_VERBAS = 3;
export const VERBA_MINIMA = 10;

export const configPadrao = (): Config => ({
  modo: 'aprovacao', tetoDia: null, tetoMes: null, metaAgendamento: null, passoVerba: 20,
  regras: Object.fromEntries(REGRAS.map((r) => [r.id, { ativa: true, valor: r.padrao }])) as Config['regras'],
  identificacao: { clinica: 'Clínica Clinex', registroCrm: '', diretor: '', crmDiretor: '', rqeDiretor: '' },
});

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v: number, d = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

export type Proposta = Pick<Decisao, 'chave' | 'tipo' | 'regra' | 'alvo' | 'titulo' | 'motivo' | 'fazer' | 'acao' | 'sugestao'>;

/** Quanto vale cada passo do funil, com o que já foi pago de verdade. É o teto de custo para não ter prejuízo na primeira compra. */
export function economia(t: { pessoas: number; agendaram: number; pagaram: number; receita: number }) {
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  return { porConversa: div(t.receita, t.pessoas), porAgendamento: div(t.receita, t.agendaram), ticket: div(t.receita, t.pagaram), taxaAgendamento: pct(t.agendaram, t.pessoas), taxaPagamento: pct(t.pagaram, t.agendaram) };
}

// ------------------------------------------------------------------------------------------------ decisões sobre os anúncios

export function avaliarLinha(l: Linha, cfg: Config, media: number, folgaTeto: number): Proposta[] {
  const out: Proposta[] = [];
  const on = (id: RegraId) => cfg.regras[id]?.ativa !== false, val = (id: RegraId) => cfg.regras[id]?.valor ?? REGRAS.find((r) => r.id === id)!.padrao;
  const add = (tipo: TipoDecisao, regra: RegraId, titulo: string, motivo: string, fazer: string, extra: Partial<Proposta> = {}) =>
    out.push({ chave: `${regra}:${l.planoId ?? l.nome}`, tipo, regra, alvo: l.nome, titulo, motivo, fazer, ...extra });
  const meta = cfg.metaAgendamento, gasto = l.gasto;
  const podeVerba = l.verbaDia !== undefined && (l.diasDesdeVerba ?? Infinity) >= DIAS_ENTRE_VERBAS;
  const doPlano = (a: AcaoMeta): Partial<Proposta> => (l.planoId && l.ativo ? { acao: a } : {});
  const manual = l.planoId ? '' : ' Este anúncio não foi criado aqui: a mudança é feita no Gerenciador da Meta.';

  let parou = false;
  if (gasto !== null && meta && l.ativo !== false) {
    const custo = l.agendaram > 0 ? gasto / l.agendaram : null;
    if (on('sem_resultado') && l.agendaram === 0 && gasto >= meta * val('sem_resultado')) {
      parou = true;
      add('pausar', 'sem_resultado', `Pausar ${l.nome}`, `Gastou ${brl(gasto)} e não agendou ninguém. O custo aceito por agendamento é ${brl(meta)}.`, `Pausar e guardar a verba.${manual}`, l.planoId ? doPlano({ tipo: 'pausar', planoId: l.planoId }) : {});
    } else if (on('caro') && custo !== null && l.agendaram >= 3 && custo > meta * (1 + val('caro') / 100)) {
      const para = l.verbaDia !== undefined ? Math.max(VERBA_MINIMA, Math.round(l.verbaDia * (1 - cfg.passoVerba / 100))) : 0;
      if (!l.planoId || (podeVerba && para < l.verbaDia!)) add('reduzir', 'caro', `Reduzir a verba de ${l.nome}`, `Cada agendamento custa ${brl(custo)}, ${num(pct(custo - meta, meta), 0)}% acima do aceito (${l.agendaram} agendamentos).`, l.planoId ? `De ${brl(l.verbaDia!)} para ${brl(para)} por dia.` : `Reduzir cerca de ${cfg.passoVerba}%.${manual}`, l.planoId ? doPlano({ tipo: 'verba', planoId: l.planoId, de: l.verbaDia!, para }) : {});
    } else if (on('escalar') && custo !== null && l.agendaram >= 5 && custo <= meta * (1 - val('escalar') / 100)) {
      const para = l.verbaDia !== undefined ? Math.floor(Math.min(l.verbaDia * (1 + cfg.passoVerba / 100), l.verbaDia + folgaTeto)) : 0;
      if (!l.planoId || (podeVerba && para > l.verbaDia!)) add('aumentar', 'escalar', `Aumentar a verba de ${l.nome}`, `Cada agendamento custa ${brl(custo)}, abaixo dos ${brl(meta)} aceitos (${l.agendaram} agendamentos).`, l.planoId ? `De ${brl(l.verbaDia!)} para ${brl(para)} por dia.` : `Aumentar cerca de ${cfg.passoVerba}%.${manual}`, l.planoId ? doPlano({ tipo: 'verba', planoId: l.planoId, de: l.verbaDia!, para }) : {});
    }
    if (on('cansaco') && !parou && l.impressoes >= 1000 && l.frequencia >= val('cansaco'))
      add('criativo', 'cansaco', `Trocar o anúncio de ${l.nome}`, `Cada pessoa já viu ${num(l.frequencia)} vezes. A partir daí o custo costuma subir.`, 'Criar anúncios novos com outro ângulo.');
  }

  if (!parou && l.pessoas >= MIN_PESSOAS) {
    const taxa = pct(l.agendaram, l.pessoas);
    if (on('atendimento') && taxa < val('atendimento'))
      add('atendimento', 'atendimento', `Olhar as conversas de ${l.nome}`, `${l.pessoas} pessoas chamaram e ${l.agendaram} agendaram (${num(taxa)}%). O anúncio está trazendo gente; o que falta é fechar.`, 'Ver por que pararam antes de colocar mais verba.');
    else if (on('destaque') && media > 0 && l.agendaram >= 5 && taxa >= media * val('destaque'))
      add('destaque', 'destaque', `${l.nome} agenda bem acima da média`, `${num(taxa)}% de quem chama agenda, contra ${num(media)}% da média dos outros (${l.pessoas} pessoas, ${l.agendaram} agendaram).`, 'Candidato a receber mais verba e a ganhar novas versões.');
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ o que anunciar (demanda do WhatsApp)

const chaveTexto = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Só vira sugestão o que é serviço de saúde: a lista de buscas tem muita palavra solta ("qual", "consulta", "resultado"). */
const SERVICO = /\b(urolog|ginecolog|endocrin|dermatolog|cardiolog|ortoped|neurolog|psiquiatr|psicolog|pediatr|oftalmolog|otorrino|gastro|reumatolog|nutricion|fisioterap|fonoaud|angiolog|vascular|mastolog|pneumolog|nefrolog|hematolog|geriatr|proctolog|infectolog|alergist|clinico geral|ultrass|ultrassonograf|usg\b|tomograf|ressonanc|raio ?x|mamograf|endoscop|colonoscop|eletrocard|ecocard|holter|preventivo|pccu|check ?up|densitometr|espirometr|morfologic|doppler)/;
const raiz = (t: string) => (SERVICO.exec(chaveTexto(t))?.[1] ?? '').replace(/ /g, '').slice(0, 7);

export function avaliarDemanda(termos: { nome: string; n: number }[], naoEncontrados: { nome: string; n: number }[], anuncios: string[], cfg: Config): Proposta[] {
  if (cfg.regras.demanda?.ativa === false) return [];
  const minimo = cfg.regras.demanda?.valor ?? 15;
  const anunciados = new Set(anuncios.map(raiz).filter(Boolean));
  const faltam = new Map<string, { nome: string; n: number }>();
  for (const t of naoEncontrados) { const r = raiz(t.nome); if (r) faltam.set(r, { nome: t.nome, n: (faltam.get(r)?.n ?? 0) + t.n }); }
  const out: Proposta[] = [], vistos = new Set<string>();
  for (const t of [...termos].sort((a, b) => b.n - a.n)) {
    const r = raiz(t.nome);
    if (!r || vistos.has(r) || anunciados.has(r) || faltam.has(r) || t.n < minimo) continue;
    vistos.add(r);
    const nome = t.nome.charAt(0).toUpperCase() + t.nome.slice(1);
    out.push({ chave: `demanda:${r}`, tipo: 'criar', regra: 'demanda', alvo: nome, titulo: `Criar campanha de ${nome}`, motivo: `${t.n} buscas no WhatsApp em 30 dias e nenhum anúncio sobre isso trouxe gente no período.`, fazer: 'Confirme que há agenda e crie a campanha.', sugestao: { servico: nome, preco: null } });
    if (out.length >= 4) break;
  }
  for (const [r, t] of [...faltam].sort((a, b) => b[1].n - a[1].n).slice(0, 2)) {
    if (t.n < Math.max(5, minimo / 2)) continue;
    out.push({ chave: `falta:${r}`, tipo: 'alerta', regra: 'demanda', alvo: t.nome, titulo: `Pacientes pedem ${t.nome}, e a Amanda não acha`, motivo: `${t.n} buscas sem resposta em 30 dias.`, fazer: 'Se a clínica atende, cadastre o nome no Clinilink antes de anunciar. Se não atende, é uma especialidade a avaliar.' });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ juntar com o que já estava

/** Dias em que uma decisão dispensada ou executada não volta a aparecer. */
const DESCANSO_DIAS = 7;

/**
 * Junta as propostas de agora com as decisões guardadas: a que já existe só atualiza o texto, a dispensada descansa 7 dias e a
 * pendente que deixou de valer some da lista.
 */
export function juntar(guardadas: Decisao[], propostas: Proposta[], agora: Date, novoId: () => string): Decisao[] {
  const iso = agora.toISOString(), porChave = new Map<string, Proposta>(propostas.map((p) => [p.chave, p]));
  const out: Decisao[] = [], ocupadas = new Set<string>();
  for (const d of guardadas) {
    const p = porChave.get(d.chave);
    if (d.status === 'pendente' || d.status === 'erro') {
      if (!p || ocupadas.has(d.chave)) continue;
      ocupadas.add(d.chave);
      out.push({ ...d, ...p, acao: p.acao, sugestao: p.sugestao, vistaEm: iso });
    } else {
      out.push(d);
      if (agora.getTime() - Date.parse(d.fechadaEm ?? d.criadaEm) < DESCANSO_DIAS * 86_400_000) ocupadas.add(d.chave);
    }
  }
  for (const p of propostas) if (!ocupadas.has(p.chave)) { ocupadas.add(p.chave); out.push({ ...p, id: novoId(), status: 'pendente', criadaEm: iso, vistaEm: iso }); }
  const fechadas = out.filter((d) => d.status === 'executada' || d.status === 'dispensada').sort((a, b) => (b.fechadaEm ?? '').localeCompare(a.fechadaEm ?? '')).slice(0, 80);
  const ORDEM: Record<TipoDecisao, number> = { pausar: 0, reduzir: 1, aumentar: 2, atendimento: 3, destaque: 4, criativo: 5, criar: 6, alerta: 7 };
  return [...out.filter((d) => d.status === 'pendente' || d.status === 'erro').sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo]), ...fechadas];
}
