import { listarCampanhas, type Campanha } from './campanhas.js';
import { montarFunil } from './funil.js';
import { montarFunilGeral, type FunilGeral, type LeadGeral } from './geral.js';

/**
 * Custo por lead POR ETAPA do funil de cada campanha (pedido do usuário em 03/12/2026, CRM V2).
 *   custo de uma etapa = valor investido na campanha ÷ número de leads que chegaram naquela etapa
 *   (conversa/lead, agendou, pagou, foi atendido) + o retorno (receita ÷ investido).
 * Os leads de uma campanha vêm de duas fontes que se somam:
 *   1) o link/código rastreado da campanha (o funil por campanha da V1, montarFunil);
 *   2) os ANÚNCIOS da Meta vinculados à campanha (`anuncios`, os títulos do funil geral, que é por onde entram os leads dos anúncios que abrem o WhatsApp direto).
 * Todas as etapas são contadas no dia em que aconteceram, dentro da janela da campanha (início até o fim ou hoje).
 */
const diaBelem = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date(iso));
const semAcento = (t: string) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const somaDias = (dia: string, n: number) => { const d = new Date(`${dia}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const MAX_DIAS = 150;

export type Etapas = { leads: number; agendaram: number; agendamentos: number; pagaram: number; atendidos: number; receita: number };
const zero = (): Etapas => ({ leads: 0, agendaram: 0, agendamentos: 0, pagaram: 0, atendidos: 0, receita: 0 });
const soma = (a: Etapas, b: Etapas): Etapas => ({ leads: a.leads + b.leads, agendaram: a.agendaram + b.agendaram, agendamentos: a.agendamentos + b.agendamentos, pagaram: a.pagaram + b.pagaram, atendidos: a.atendidos + b.atendidos, receita: a.receita + b.receita });

function etapasDosAnuncios(leads: LeadGeral[], c: Campanha, de: string, ate: string): Etapas {
  const alvo = new Set((c.anuncios ?? []).map(semAcento));
  const e = zero();
  if (!alvo.size) return e;
  const dentro = (iso?: string) => !!iso && diaBelem(iso) >= de && diaBelem(iso) <= ate;
  for (const l of leads) {
    if (!alvo.has(semAcento(l.titulo))) continue;
    if (dentro(l.quando)) e.leads++;
    if (l.agendou && dentro(l.agendadoEm)) { e.agendaram++; e.agendamentos += l.agendamentos || 1; }
    if (l.pagou && dentro(l.pagoEm)) { e.pagaram++; e.receita += l.valorPago || 0; }
    if (l.atendido && dentro(l.atendidoEm)) e.atendidos++;
  }
  return e;
}

export const custosDe = (investimento: number, t: Etapas) => ({
  lead: div(investimento, t.leads), agendamento: div(investimento, t.agendaram), pagamento: div(investimento, t.pagaram), atendido: div(investimento, t.atendidos),
  roas: investimento > 0 ? t.receita / investimento : null,
});

let cache: { em: number; dados: unknown } | null = null;

export async function custosDasCampanhas(hoje: string) {
  if (cache && Date.now() - cache.em < 60_000) return cache.dados;
  const campanhas = await listarCampanhas(true);
  const janelas = campanhas.map((c) => {
    const ate = c.fim && c.fim < hoje ? c.fim : hoje;
    const de = c.inicio > somaDias(hoje, -MAX_DIAS) ? c.inicio : somaDias(hoje, -MAX_DIAS);
    return { c, de, ate: ate < de ? de : ate };
  });
  const menor = [...janelas.map((j) => j.de), somaDias(hoje, -60)].sort()[0];
  let geral: FunilGeral | null = null;
  try { geral = await montarFunilGeral(menor, hoje); } catch (e) { console.error('[aquisicao] custos: funil geral falhou:', (e as Error).message); }
  const leads = geral?.leads ?? [];
  const lista = [];
  for (const { c, de, ate } of janelas) {
    const fl = await montarFunil({ desde: de, ate }).then((r) => r.campanhas.find((x) => x.campanha.id === c.id)?.metricas).catch(() => undefined);
    const link: Etapas = fl ? { leads: fl.leads, agendaram: fl.agendaram, agendamentos: fl.agendaram, pagaram: fl.pagaram, atendidos: fl.atendidos, receita: fl.receita } : zero();
    const anuncios = etapasDosAnuncios(leads, c, de, ate);
    const total = soma(link, anuncios);
    const investimento = Number(c.investimento) || 0;
    lista.push({ campanha: c, janela: { de, ate }, investimento, fontes: { link, anuncios }, totais: total, custos: custosDe(investimento, total) });
  }
  // anúncios que a Amanda viu chegar (para vincular a uma campanha): título, etiqueta e quantas pessoas
  const vistos = new Map<string, { titulo: string; etiqueta: string | null; pessoas: number }>();
  for (const l of leads) { const k = semAcento(l.titulo); const v = vistos.get(k) ?? { titulo: l.titulo, etiqueta: l.etiqueta, pessoas: 0 }; v.pessoas++; vistos.set(k, v); }
  const dados = { atualizadoEm: new Date().toISOString(), janelaAnuncios: { de: menor, ate: hoje }, campanhas: lista, anunciosConhecidos: [...vistos.values()].sort((a, b) => b.pessoas - a.pessoas) };
  cache = { em: Date.now(), dados };
  return dados;
}
export const limparCacheCustos = () => { cache = null; };
