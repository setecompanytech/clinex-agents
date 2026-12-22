import type { Lead } from '../motor.js';
import { ehPessoa } from '../sincroniaCardLead.js';
import { classeDaEtapa, diaBRT, etapaDe, etapaHist, stageIdDoHistorico, valorExibido } from './regras.js';
import type { EstadoFunis, Funil } from './tipos.js';

/**
 * Placar do time pelo Kanban (pedido de 18/12/2026: "tem que analisar orçamentos com a opção de analisar no show também; tem que bater as
 * colunas certo"). Antes o placar lia o histórico do lead, misturava os dois pipelines e não batia com as colunas. Agora é um pipeline por
 * vez e cada número é um card que ENTROU numa coluna daquele Kanban no período, contado uma vez por pessoa e grupo:
 *  a = a coluna de "respondeu" do funil (Em negociação; no No-show, Retomada), b = Agendado, c = convertido ativo / Recuperado,
 *  d = perda (Sem retorno, Descarte, Perdido), o = as outras colunas de trabalho.
 * Quem fez: quem arrastou o card. Quando o card andou porque o lead mudou ("CRM (lead)"), vale quem mudou o lead (o evento do lead no mesmo
 * minuto). Movimento automático (paciente respondeu, conferência do Clinilink, sistema) que é resultado do lead (respondeu, agendou,
 * converteu) vai para quem trabalha o lead (responsável do card); o resto automático fica com o nome da automação (linha "Fora da equipe").
 * Conversões: só cards que ESTÃO hoje na coluna de convertido e entraram nela no período (a mesma data do selo "Conversão" e do Mapa de
 * conversão), e contam para quem trabalha o lead (responsável do card), não para quem arrastou: a Vanuza arrasta a maioria das conversões
 * da equipe. A orgânica (paciente foi direto à recepção) conta, desde 22/12/2026 (modelo do relatório diário), para quem MOVEU o card
 * para Convertido orgânico (coluna org da linha); movida por automação (conferência do Clinilink) fica só no total.
 */
export type GrupoPlacar = 'a' | 'b' | 'c' | 'd' | 'o';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function grupoDaColuna(label: string): GrupoPlacar | 'org' {
  const c = classeDaEtapa(label), n = norm(label);
  if (c === 'ganho_organico') return 'org';
  if (c === 'ganho_ativo' || c === 'recuperado') return 'c';
  if (c === 'agendado') return 'b';
  if (c === 'perda') return 'd';
  if (/em negociacao|retomada/.test(n)) return 'a';
  return 'o';
}

/** nome de uma pessoa da equipe (não automação, Clinilink, paciente, IA ou o próprio CRM) */
export const ehDoTime = (n?: string): n is string => !!n?.trim() && ehPessoa(n) && !/clinilink|paciente|sistema|automa|confer|motor|sem autor|^ia\b|^crm\b|whatsapp/i.test(n);

type Linha = { n: string; a: string[]; b: string[]; c: string[]; d: string[]; o: string[]; org: string[]; val: number; valOrg: number };

export function placarDoFunil(est: EstadoFunis, leads: Lead[], f: Funil, de: string, ate: string, unidade?: string) {
  const leadDoCard = new Map(leads.filter((l) => l.cardId).map((l) => [l.cardId as string, l] as const));
  const linhas = new Map<string, Linha>();
  const L = (n: string) => { let x = linhas.get(n); if (!x) { x = { n, a: [], b: [], c: [], d: [], o: [], org: [], val: 0, valOrg: 0 }; linhas.set(n, x); } return x; };
  const org = { n: 0, v: 0, ids: [] as string[] };
  const colunas: Record<GrupoPlacar | 'org', string[]> = { a: [], b: [], c: [], d: [], o: [], org: [] };
  f.stages.forEach((e, i) => { const g = grupoDaColuna(e.label); if (i > 0) colunas[g].push(e.label); });
  const dentro = (em: string) => { const d = diaBRT(em); return d >= de && d <= ate; };
  const pessoa = ehDoTime;

  for (const a of est.atribuicoes) {
    if (a.funilId !== f.id || a.caseStatus === 'removido') continue;
    if (unidade && (a.ultimoSnapshot.unidade ?? '') !== unidade) continue;
    const l = leadDoCard.get(a.cardId);
    const id = l ? l.id : `card:${a.cardId}`;
    // quem trabalha o lead: o responsável do card; sem ele, o atendente do lead; sem ele, quem fez o último contato com o paciente
    const r0 = est.extras[a.cardId]?.responsavel, contato = l ? [...l.eventos].reverse().find((e) => e.tipo === 'contato' && pessoa(e.atendente))?.atendente : undefined;
    const resp = pessoa(r0) ? r0 : pessoa(l?.atendente) ? (l?.atendente as string) : contato ?? '';
    const valor = valorExibido(a, est.extras[a.cardId]);
    const atual = etapaDe(f, a.stageId);
    const gAtual = atual ? grupoDaColuna(atual.label) : null;
    const quem = (por: string, em: string, g: GrupoPlacar | 'org') => {
      const p = por.trim();
      if (pessoa(p)) return p;
      if (/^crm \(lead\)$/i.test(p) && l) { // o card seguiu o lead: vale quem mudou o lead naquele minuto
        const t = Date.parse(em);
        const ev = [...l.eventos].reverse().find((e) => { const q = Date.parse(e.quando); return q <= t + 60_000 && q >= t - 10 * 60_000 && pessoa(e.atendente); });
        if (ev?.atendente) return ev.atendente;
      }
      if ((g === 'a' || g === 'b' || g === 'c') && resp) return resp;
      return p || 'Sistema';
    };
    const vistos = new Set<string>(); // um card conta uma vez por pessoa e grupo
    for (let i = 1; i < a.historico.length; i++) {
      const m = a.historico[i];
      if (!dentro(m.em)) continue;
      const e = etapaHist(f, stageIdDoHistorico(m));
      if (!e) continue;
      const g = grupoDaColuna(e.label);
      if (g === 'c' || g === 'org') continue; // conversões: abaixo, pelo card que está hoje na coluna
      const who = quem(m.por ?? '', m.em, g);
      const k = who + '|' + g;
      if (vistos.has(k)) continue;
      vistos.add(k);
      L(who)[g].push(id);
    }
    if (gAtual === 'c' || gAtual === 'org') { // entrou na coluna de convertido (a última entrada) no período
      const ult = [...a.historico].reverse().find((m) => { const e = etapaHist(f, stageIdDoHistorico(m)); return e && grupoDaColuna(e.label) === gAtual; });
      if (ult && dentro(ult.em)) {
        if (gAtual === 'org') {
          org.n++; org.v += valor; org.ids.push(id);
          const who = quem(ult.por ?? '', ult.em, 'org'); // quem moveu o card para Convertido orgânico (o card que seguiu o lead: quem mexeu no lead)
          if (pessoa(who)) { const x = L(who); if (!x.org.includes(id)) x.org.push(id); x.valOrg += valor; }
        }
        // conversão: para quem trabalha o lead (regra do time, igual ao placar antigo), mesmo que outra pessoa tenha arrastado o card
        else { const x = L(resp || quem(ult.por ?? '', ult.em, 'c')); x.c.push(id); x.val += valor; }
      }
    }
  }
  // nome curto ("Rafaela") junta com o nome completo do time ("RAFAELA DOS REIS BARROS") quando só um nome completo começa por ele
  const N = (s: string) => norm(s).trim();
  for (const x of [...linhas.values()]) {
    if (/\s/.test(x.n.trim()) || !pessoa(x.n)) continue;
    const alvo = [...linhas.values()].filter((y) => y !== x && /\s/.test(y.n.trim()) && N(y.n).split(/\s+/)[0] === N(x.n));
    if (alvo.length !== 1) continue;
    const y = alvo[0];
    for (const g of ['a', 'b', 'c', 'd', 'o', 'org'] as const) for (const id of x[g]) if (!y[g].includes(id)) y[g].push(id);
    y.val += x.val; y.valOrg += x.valOrg; linhas.delete(x.n);
  }
  return { funil: { id: f.id, nome: f.nome, dimensao: f.dimensao }, de, ate, colunas, linhas: [...linhas.values()].map((x) => ({ ...x, pessoa: pessoa(x.n) })), org };
}
