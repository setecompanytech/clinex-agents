import { atualizarLeadsDoBanco, bancoFora, estado, pronto } from '../crm/banco.js';
import { chaveTel } from './funil.js';
import type { FunilGeral, NoShowCrm } from './geral.js';

const diaBelem = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date(iso));
const espera = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms).unref?.(); });

/**
 * Pedido de 15/12/2026: no funil de aquisição, quem agendou e faltou leva a etiqueta "No-show" e, se o paciente está no funil
 * No-show do CRM, a coluna em que ele está lá. O card do No-show tem o id do agendamento do Clinilink (combo: todos os ids que agrupa);
 * agendamento guardado antes de o funil levar o id casa pelo telefone + dia da consulta. Feito na resposta (não no cache do funil),
 * para a coluna estar sempre atual; o CRM é relido no máximo a cada 10 min e a resposta não espera mais que 3 s por ele.
 */
export async function comNoShowDoCrm(d: FunilGeral): Promise<FunilGeral> {
  if (!d.leads?.some((l) => l.faltas?.length)) return d;
  await Promise.race([pronto().then(() => atualizarLeadsDoBanco(10 * 60_000)), espera(3_000)]).catch(() => { /* segue com a memória */ });
  // CRM sem o banco (Supabase fora na subida da instância): sem a informação, em vez de dizer "não está no CRM" (crm ausente na resposta)
  const fn = estado.pipelines.funis.find((f) => f.dimensao === 'agendamento');
  if (!fn || bancoFora()) return d;
  const etapas = new Map(fn.stages.map((s) => [s.id, s]));
  const porId = new Map<string, NoShowCrm>(), porTelDia = new Map<string, NoShowCrm>();
  for (const a of estado.pipelines.atribuicoes) {
    if (a.funilId !== fn.id || a.caseStatus === 'removido') continue;
    const s = etapas.get(a.stageId);
    if (!s) continue;
    const info: NoShowCrm = { coluna: s.label, cor: s.color, desde: a.enteredAt };
    const snap = a.ultimoSnapshot ?? a.originSnapshot;
    for (const id of [a.cardId, ...(snap?.agendamentoIds ?? [])]) porId.set(id, info);
    const tel = chaveTel(snap?.contato);
    if (tel && snap?.criadoEm) porTelDia.set(`${tel}|${diaBelem(snap.criadoEm)}`, info);
  }
  return {
    ...d,
    leads: d.leads.map((l) => (l.faltas?.length
      ? { ...l, faltas: l.faltas.map((f) => ({ ...f, crm: (f.id ? porId.get(f.id) : undefined) ?? porTelDia.get(`${chaveTel(l.telefone)}|${diaBelem(f.data)}`) ?? null })) }
      : l)),
  };
}
