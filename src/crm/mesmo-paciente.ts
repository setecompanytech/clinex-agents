import type { Estado } from './banco.js';
import { aplicar, hojeDe, proximoPasso, type EventoLead, type Lead } from './motor.js';
import { chaveFone, ehEnvio } from './whatsapp.js';

/**
 * O mesmo paciente com dois orçamentos (ou agendamentos) vira dois leads com o mesmo telefone. A trava do envio manda cada
 * mensagem uma vez só para o número, então o segundo lead ficava parado em Em aberto, marcado como atrasado para sempre,
 * enquanto o paciente era trabalhado no outro. Aqui o segundo lead acompanha o primeiro: quando a mensagem do passo dele já
 * saiu para o mesmo número (depois que ele entrou), o passo fica registrado como feito, com o lead de onde saiu. Daí em diante a
 * IA não envia nada por ele sozinha (ia-disparo.ts): ele só acompanha os envios do outro.
 */
export const PREFIXO_COBERTURA = 'Acompanhou o outro orçamento';
export const ehCobertura = (e: Pick<EventoLead, 'tipo' | 'texto'>) => e.tipo === 'contato' && e.texto.startsWith(PREFIXO_COBERTURA);

const chaveValida = (l: Lead) => { const k = l.telefone ? chaveFone(l.telefone) : ''; return k.length >= 10 ? k : ''; };
/** Quando começou a fase atual do lead (o primeiro evento dela), ou quando ele entrou. */
const inicioDaFase = (l: Lead) => { const e = l.eventos.find((x) => x.fase === l.faseId); return Math.max(Date.parse(l.criadoEm) || 0, e ? Date.parse(e.quando) || 0 : 0); };
const dataHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(',', ' às');

/** Registra nos leads irmãos o passo que já saiu para o mesmo número. Devolve quantos leads mudaram. Nunca envia nada. */
export function cobrirPeloMesmoPaciente(estado: Estado, agora: Date): number {
  const hoje = hojeDe(agora), ate = agora.getTime();
  const porFone = new Map<string, Lead[]>();
  for (const l of estado.leads) {
    const k = l.demo ? '' : chaveValida(l);
    if (k) porFone.set(k, [...(porFone.get(k) ?? []), l]);
  }
  let mudou = 0;
  for (const grupo of porFone.values()) {
    if (grupo.length < 2) continue;
    for (const b of grupo) {
      if (b.fonte === 'site') continue;
      const px = proximoPasso(b, hoje);
      if (!px || px.situacao === 'futura' || !px.passo.msg) continue;
      if (b.eventos.some((e) => e.tipo === 'contato' && e.passo === px.passo.id && e.fase === b.faseId && e.canal === 'whatsapp')) continue;
      const desde = inicioDaFase(b);
      let fonte: { lead: Lead; e: EventoLead } | null = null;
      for (const a of grupo) {
        if (a === b) continue;
        for (const e of a.eventos) {
          const t = Date.parse(e.quando);
          if (e.tipo !== 'contato' || !ehEnvio(e.texto) || e.passo !== px.passo.id || t < desde || t > ate) continue;
          if (!fonte || t > Date.parse(fonte.e.quando)) fonte = { lead: a, e };
        }
      }
      if (!fonte) continue;
      const { lead: a, e } = fonte;
      try {
        aplicar(b, {
          tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: px.passo.id, msg: e.msg ?? px.passo.msg, auto: true, atendente: 'IA',
          texto: `${PREFIXO_COBERTURA} do mesmo paciente: a Msg ${e.msg ?? px.passo.msg} (${px.passo.rotulo}) saiu para este número em ${dataHora(e.quando)}, pelo orçamento de ${a.exame || 'outro exame'} (lead ${a.id}). Não foi reenviada.`,
        }, agora);
        mudou++;
      } catch { /* limite de contatos do dia ou passo que não cabe: tenta na próxima rodada */ }
    }
  }
  return mudou;
}

// ------------------------------------------------------------------------------------------------ vínculo entre os cards

/** Os leads de onde vieram as mensagens que este lead acompanhou (o id fica no texto da cobertura). */
export const leadsSeguidos = (l: Lead): string[] => [...new Set(l.eventos.filter(ehCobertura).map((e) => /\(lead ([\w-]+)\)/.exec(e.texto)?.[1]).filter((x): x is string => !!x))];

/** Outro orçamento do mesmo paciente ligado a um card. papel 'segue': este card acompanha o outro; 'seguido': as mensagens saem por este. */
export type Vinculo = { cardId: string | null; leadId: string; codigo: string | null; itens: string[]; valor: number; etapa: string | null; funil: string | null; papel: 'segue' | 'seguido' };

/** Para cada card, os orçamentos do mesmo paciente ligados a ele (nos dois sentidos). Só leitura. */
export function vinculosPorCard(estado: Estado): Map<string, Vinculo[]> {
  const P = estado.pipelines;
  const porId = new Map(estado.leads.map((l) => [l.id, l] as const));
  const atrib = new Map(P.atribuicoes.map((a) => [a.cardId, a] as const));
  const resumo = (l: Lead, papel: Vinculo['papel']): Vinculo => {
    const a = l.cardId ? atrib.get(l.cardId) : undefined;
    const f = a ? P.funis.find((x) => x.id === a.funilId) : undefined;
    const s = a?.ultimoSnapshot;
    return { cardId: a ? a.cardId : null, leadId: l.id, codigo: s?.codigo ?? null, itens: s?.itens?.length ? s.itens : l.exame ? [l.exame] : [], valor: s?.valor ?? l.valor,
      etapa: f?.stages.find((x) => x.id === a!.stageId)?.label ?? null, funil: f?.nome ?? null, papel };
  };
  const out = new Map<string, Vinculo[]>();
  const poe = (cardId: string | undefined, v: Vinculo) => {
    if (!cardId || v.cardId === cardId) return;
    const lista = out.get(cardId) ?? [];
    if (!lista.some((x) => x.leadId === v.leadId)) lista.push(v);
    out.set(cardId, lista);
  };
  for (const b of estado.leads) {
    if (!b.cardId) continue;
    for (const id of leadsSeguidos(b)) {
      const a = porId.get(id);
      if (!a) continue;
      poe(b.cardId, resumo(a, 'segue'));
      poe(a.cardId, resumo(b, 'seguido'));
    }
  }
  return out;
}
