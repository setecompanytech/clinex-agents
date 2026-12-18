import { estado, salvar } from './banco.js';
import { automatizar } from './motor.js';
import { alinharCardsELeads, atribuirResponsaveis } from './sincroniaCardLead.js';
import { cfgDeRegras, logDoGuia, rodarRegras } from './automacoes.js';
import { andarNoShow, recuperadosEmSegundoPlano } from './noshow-fluxo.js';
import { prazoDasColunas } from './prazo-coluna.js';

/**
 * As regras do guia que andam com o tempo (Sem retorno no D3, descarte no D8, cadência parada, negociação parada) e as automações
 * dos funis (e o funil de No-show, noshow-fluxo.ts). Roda nas chamadas do CRM e, desde 15/12/2026, também na rodada da IA (a cada 10 min, das 8h às 19h): antes só andava
 * quando alguém abria o CRM.
 */
/** Aplica o que o guia faz sozinho com o tempo em todos os leads. */
export function automatizarTodos(agora: Date) {
  let mudou = 0;
  const antes = new Map(estado.leads.map((l) => [l.id, l.status as string]));
  const cfg = cfgDeRegras(estado.automacoes);
  for (const l of estado.leads) mudou += automatizar(l, agora, cfg);
  { const s = alinharCardsELeads(estado, agora); mudou += s.leads + s.cards; } // card e lead sempre dizendo a mesma coisa
  mudou += andarNoShow(estado, agora); // o funil de No-show pelo guia: Retomada 1 -> Sem retorno -> Perdido (16/12/2026)
  mudou += prazoDasColunas(estado, agora); // passou do prazo da coluna no Kanban -> próxima etapa (18/12/2026)
  recuperadosEmSegundoPlano(agora); // uma vez por dia: quem faltou e já voltou no Clinilink vai para Recuperado
  mudou += atribuirResponsaveis(estado); // responsável = quem movimentou o lead primeiro
  const log = [...logDoGuia(antes, estado.leads, estado.automacoes, agora), ...rodarRegras(estado.leads, estado.automacoes, agora)];
  if (log.length) { estado.logAuto = [...log.reverse(), ...estado.logAuto].slice(0, 300); mudou += log.length; }
  if (mudou) salvar();
  return mudou;
}
