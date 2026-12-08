import { randomUUID } from 'node:crypto';
import { gerarCodigo, listarCampanhas, novaId, salvarCampanha, textoWhats, type Campanha } from '../aquisicao/campanhas.js';
import { limparCacheCustos } from '../aquisicao/custos.js';
import { montarFunilGeral, type FunilGeral } from '../aquisicao/geral.js';
import { montarBI } from '../bi/fonte.js';
import { estadoAtivo, travaCurta } from '../lib/estado.js';
import { evt } from '../lib/log.js';
import { gravarConfig, gravarDiario, gravarFoto, gravarPlano, lerConfig, lerDiario, lerFoto, lerPlano, listarPlanos, type Foto } from './armazem.js';
import { conferirPlano, faltaIdentificacao, rodape } from './conformidade.js';
import { criarCampanha } from './ia.js';
import * as meta from './meta.js';
import { avaliarDemanda, avaliarLinha, economia, juntar, REGRAS, VERBA_MINIMA, type Proposta } from './motor.js';
import type { Briefing, Config, Decisao, Genero, Linha, Modo, Plano, RegraId, Variacao } from './tipos.js';

/** Liga o motor (puro) ao sistema: funil real, Meta, banco e a execução das decisões. */

export class TrafegoError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const diaBelem = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(d);
const somaDias = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diasDesde = (iso: string | undefined, agora: Date) => (iso ? (agora.getTime() - Date.parse(iso)) / 86_400_000 : undefined);
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const anota = (p: Plano, quem: string, oque: string, agora = new Date()) => { p.historico = [{ quando: agora.toISOString(), quem, oque }, ...(p.historico ?? [])].slice(0, 60); p.atualizadoEm = agora.toISOString(); };
const idsDoPlano = (p: Plano) => p.variacoes.map((v) => v.metaAnuncioId).filter((x): x is string => !!x);
const noAr = (ps: Plano[]) => ps.filter((p) => p.status === 'ativo');
const verbaNoAr = (ps: Plano[]) => noAr(ps).reduce((t, p) => t + p.briefing.orcamentoDia, 0);

// ------------------------------------------------------------------------------------------------ números

type DadosMeta = { gastos: meta.Gasto[]; noAr: Set<string> } | null;

export function montarLinhas(funil: FunilGeral, planos: Plano[], m: DadosMeta, agora: Date): Linha[] {
  const doPlano = new Map<string, Plano>();
  for (const p of planos) for (const id of idsDoPlano(p)) doPlano.set(id, p);
  const somaGasto = (ids: Set<string>) => {
    const gs = m ? m.gastos.filter((g) => ids.has(g.anuncioId)) : [];
    return { gasto: m ? gs.reduce((t, g) => t + g.gasto, 0) : null, impressoes: gs.reduce((t, g) => t + g.impressoes, 0), cliques: gs.reduce((t, g) => t + g.cliques, 0), frequencia: Math.max(0, ...gs.map((g) => g.frequencia)) };
  };
  const linhas: Linha[] = [];
  // anúncios que já existiam na conta: agrupados pelo título, como no funil de aquisição
  for (const a of funil.anuncios) {
    const ids = new Set(funil.leads.filter((l) => l.titulo === a.titulo).map((l) => l.anuncio));
    if ([...ids, a.anuncio].some((id) => doPlano.has(id))) continue;
    linhas.push({ nome: a.titulo, pessoas: a.pessoas, agendaram: a.agendaram, pagaram: a.pagaram, receita: a.receita, ...somaGasto(ids), ...(m ? { ativo: [...ids].some((id) => m.noAr.has(id)) } : {}) });
  }
  // campanhas criadas aqui: pelo id de cada anúncio
  for (const p of planos) {
    const ids = new Set(idsDoPlano(p));
    if (!ids.size) continue;
    const ls = funil.leads.filter((l) => ids.has(l.anuncio)), pagos = ls.filter((l) => l.noPeriodo.pagou);
    linhas.push({
      nome: p.nome, planoId: p.id, pessoas: ls.filter((l) => l.noPeriodo.mensagem).length, agendaram: ls.filter((l) => l.noPeriodo.agendou).length, pagaram: pagos.length, receita: pagos.reduce((t, l) => t + (l.valorPago || 0), 0),
      ...somaGasto(ids), ativo: p.status === 'ativo', verbaDia: p.briefing.orcamentoDia, diasNoAr: diasDesde(p.ativadoEm, agora), diasDesdeVerba: diasDesde(p.verbaMudouEm ?? p.ativadoEm, agora),
    });
  }
  return linhas.sort((a, b) => b.pessoas - a.pessoas);
}

async function lerMeta(desde: string, ate: string): Promise<{ dados: DadosMeta; aviso?: string }> {
  if (!meta.metaLe()) return { dados: null };
  try { const [gastos, ids] = await Promise.all([meta.gastos(desde, ate), meta.anunciosNoAr()]); return { dados: { gastos, noAr: ids } }; }
  catch (e) { return { dados: null, aviso: (e as Error).message }; }
}

async function numeros(agora: Date, planos: Plano[]) {
  const hoje = diaBelem(agora), desde = somaDias(hoje, -29);
  const [funil, m] = await Promise.all([montarFunilGeral(desde, hoje), lerMeta(desde, hoje)]);
  const linhas = montarLinhas(funil, planos, m.dados, agora), t = funil.total;
  const foto: Foto = {
    em: agora.toISOString(), periodo: { de: desde, ate: hoje }, total: { pessoas: t.pessoas, agendaram: t.agendaram, pagaram: t.pagaram, receita: t.receita }, gasto: m.dados ? m.dados.gastos.reduce((s, x) => s + x.gasto, 0) : null, linhas,
    aviso: m.aviso ?? (funil.avisoClinilink ? 'O Clinilink está respondendo devagar: parte dos pagamentos e atendimentos pode ainda não aparecer aqui.' : null),
  };
  await gravarFoto(foto).catch(() => undefined);
  return { funil, meta: m, linhas, foto };
}
const FOTO_VALE_MS = 24 * 3_600_000;

/** Resumo sem dado de paciente, para a IA escrever a campanha sabendo o que já funciona. */
function contexto(funil: FunilGeral): string {
  const t = funil.total, e = economia(t);
  return [
    `No total: ${t.pessoas} conversas vindas de anúncio, ${t.agendaram} pessoas agendaram (${e.taxaAgendamento.toFixed(1)}%), ${t.pagaram} pagaram, ${brl(t.receita)} recebidos.`,
    ...funil.anuncios.slice(0, 8).map((a) => `- "${a.titulo}": ${a.pessoas} conversas, ${a.agendaram} agendaram (${(a.conversao ?? 0).toFixed(1)}%), ${a.pagaram} pagaram, ${brl(a.receita)}.`),
  ].join('\n');
}

// ------------------------------------------------------------------------------------------------ o que falta para ir ao ar

export type Item = { id: string; ok: boolean; texto: string; como: string };
export function checklist(p: Plano, c: Config): Item[] {
  const ruins = conferirPlano(p).filter((a) => a.nivel === 'bloqueia'), falta = faltaIdentificacao(c);
  const semArte = p.variacoes.filter((v) => !v.imagemHash).length;
  return [
    { id: 'textos', ok: !ruins.length, texto: 'Textos dentro das regras do CFM e da Meta', como: ruins.length ? `${ruins.length} ponto(s) para corrigir nos anúncios.` : '' },
    { id: 'identificacao', ok: !falta.length, texto: 'Clínica e diretor técnico identificados', como: falta.length ? `Falta ${falta.join(', ')}. Preencha em Regras e limites.` : '' },
    { id: 'limites', ok: c.tetoDia !== null && c.tetoMes !== null, texto: 'Teto de gasto definido', como: c.tetoDia !== null && c.tetoMes !== null ? '' : 'Defina o teto por dia e por mês em Regras e limites.' },
    { id: 'meta', ok: meta.metaPublica(), texto: 'Conta da Meta conectada', como: meta.metaPublica() ? '' : 'Veja o passo a passo em Conexão.' },
    { id: 'artes', ok: !semArte, texto: 'Imagem em todos os anúncios', como: semArte ? `Falta em ${semArte} anúncio(s).` : '' },
  ];
}

// ------------------------------------------------------------------------------------------------ tela

export async function painel(aoVivo = false, agora = new Date()) {
  const [c, planos, diario, guardada] = await Promise.all([lerConfig(), listarPlanos(), lerDiario(), aoVivo ? undefined : lerFoto()]);
  const f = guardada && agora.getTime() - Date.parse(guardada.em) < FOTO_VALE_MS ? guardada : (await numeros(agora, planos)).foto;
  return {
    fotoEm: f.em, periodo: f.periodo, config: c, regras: REGRAS, decisoes: diario.decisoes, ultima: diario.ultima,
    resumo: { ...f.total, gasto: f.gasto, custoAgendamento: f.gasto !== null && f.total.agendaram ? f.gasto / f.total.agendaram : null, economia: economia(f.total), verbaNoAr: verbaNoAr(planos) },
    aviso: f.aviso, linhas: f.linhas,
    meta: { le: meta.metaLe(), publica: meta.metaPublica(), variaveis: meta.VARIAVEIS_META.map((v) => ({ nome: v.nome, oque: v.oque, ok: v.ok() })) },
    planos: planos.map((p) => ({ ...p, achados: conferirPlano(p), checklist: checklist(p, c) })),
    identificacao: { falta: faltaIdentificacao(c), rodape: faltaIdentificacao(c).length ? null : rodape(c) },
  };
}

// ------------------------------------------------------------------------------------------------ configuração

const numero = (v: unknown, min: number, max: number, nome: string): number => {
  const s = String(v ?? '').trim(), n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  if (!s || !Number.isFinite(n) || n < min || n > max) throw new TrafegoError(`${nome}: informe um valor entre ${min.toLocaleString('pt-BR')} e ${max.toLocaleString('pt-BR')}.`);
  return n;
};
const opcional = (v: unknown, min: number, max: number, nome: string) => (v === null || v === undefined || String(v).trim() === '' ? null : numero(v, min, max, nome));
const texto = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const MODOS: Modo[] = ['desligado', 'aprovacao', 'autonomo'];

export async function mudarConfig(b: Record<string, unknown>, quem: string): Promise<Config> {
  const c = await lerConfig();
  if ('tetoDia' in b) c.tetoDia = opcional(b.tetoDia, VERBA_MINIMA, 10_000, 'Teto por dia');
  if ('tetoMes' in b) c.tetoMes = opcional(b.tetoMes, VERBA_MINIMA, 300_000, 'Teto por mês');
  if ('metaAgendamento' in b) c.metaAgendamento = opcional(b.metaAgendamento, 1, 5_000, 'Custo aceito por agendamento');
  if ('passoVerba' in b) c.passoVerba = numero(b.passoVerba, 5, 50, 'Passo da verba');
  if (b.regras && typeof b.regras === 'object') for (const r of REGRAS) {
    const x = (b.regras as Record<string, { ativa?: unknown; valor?: unknown }>)[r.id];
    if (x) c.regras[r.id as RegraId] = { ativa: x.ativa !== false, valor: x.valor === undefined ? c.regras[r.id].valor : numero(x.valor, r.min, r.max, r.nome) };
  }
  if (b.identificacao && typeof b.identificacao === 'object') for (const k of Object.keys(c.identificacao) as (keyof Config['identificacao'])[]) if (k in b.identificacao) c.identificacao[k] = texto((b.identificacao as Record<string, unknown>)[k], 100);
  if ('modo' in b) {
    if (!MODOS.includes(b.modo as Modo)) throw new TrafegoError('Modo inválido.');
    c.modo = b.modo as Modo;
  }
  if (c.modo === 'autonomo') {
    const falta = [c.tetoDia === null && 'teto por dia', c.tetoMes === null && 'teto por mês', c.metaAgendamento === null && 'custo aceito por agendamento', !meta.metaPublica() && 'conta da Meta conectada'].filter(Boolean);
    if (falta.length) { if (b.modo === 'autonomo') throw new TrafegoError(`Para a IA agir sozinha, falta: ${falta.join(', ')}.`); c.modo = 'aprovacao'; }
  }
  c.alteradoEm = new Date().toISOString(); c.alteradoPor = quem;
  await gravarConfig(c);
  return c;
}

// ------------------------------------------------------------------------------------------------ criar e editar campanhas

const UNIDADES = ['Guamá', 'Telégrafo'];
const GENEROS: Genero[] = ['todos', 'feminino', 'masculino'];
export function validarBriefing(b: Record<string, unknown>): Briefing {
  const servico = texto(b.servico, 60);
  if (servico.length < 3) throw new TrafegoError('Diga qual consulta ou exame vai ser anunciado.');
  const genero = (b.genero ?? 'todos') as Genero;
  if (!GENEROS.includes(genero)) throw new TrafegoError('Gênero inválido.');
  const idadeMin = numero(b.idadeMin ?? 18, 18, 65, 'Idade mínima'), idadeMax = numero(b.idadeMax ?? 65, 18, 65, 'Idade máxima');
  if (idadeMin > idadeMax) throw new TrafegoError('A idade mínima precisa ser menor que a máxima.');
  const unidades = (Array.isArray(b.unidades) ? b.unidades : []).map(String).filter((u) => UNIDADES.includes(u));
  if (!unidades.length) throw new TrafegoError('Marque em qual unidade este serviço é atendido.');
  return {
    servico, genero, idadeMin: Math.round(idadeMin), idadeMax: Math.round(idadeMax), preco: opcional(b.preco, 1, 20_000, 'Preço'),
    unidades, orcamentoDia: numero(b.orcamentoDia, VERBA_MINIMA, 5_000, 'Verba por dia'), dias: Math.round(numero(b.dias, 3, 90, 'Duração em dias')), raioKm: Math.round(numero(b.raioKm ?? 15, 1, 80, 'Distância')), diferenciais: texto(b.diferenciais, 400),
  };
}

export async function criarPlano(corpo: Record<string, unknown>, quem: string): Promise<Plano> {
  const briefing = validarBriefing(corpo), hoje = diaBelem(new Date());
  const funil = await montarFunilGeral(somaDias(hoje, -29), hoje).catch(() => null);
  const { nome, estrategia, publico, variacoes, saudacao, mensagemWhats, palavras, negativas, autor } = await criarCampanha(briefing, funil ? contexto(funil) : 'sem histórico');
  const agora = new Date().toISOString();
  const p: Plano = { id: randomUUID(), nome, status: 'rascunho', criadoEm: agora, criadoPor: quem, atualizadoEm: agora, briefing, estrategia, publico, variacoes, saudacao, mensagemWhats, palavras, negativas, autor, historico: [] };
  anota(p, quem, `Campanha criada (${autor})`);
  await gravarPlano(p);
  return p;
}

const exigirPlano = async (id: string) => { const p = await lerPlano(id); if (!p || p.status === 'arquivado') throw new TrafegoError('Campanha não encontrada.', 404); return p; };
const publicado = (p: Plano) => Boolean(p.meta?.campanhaId) || ['publicado', 'ativo', 'pausado'].includes(p.status);

export async function editarPlano(id: string, b: Record<string, unknown>, quem: string): Promise<Plano> {
  const p = await exigirPlano(id);
  if (publicado(p)) throw new TrafegoError('Esta campanha já foi publicada. Para mudar os textos, crie outra.', 409);
  if (typeof b.nome === 'string' && texto(b.nome, 60).length >= 2) p.nome = texto(b.nome, 60);
  if (typeof b.saudacao === 'string') p.saudacao = texto(b.saudacao, 160);
  if (typeof b.mensagemWhats === 'string') p.mensagemWhats = texto(b.mensagemWhats, 120);
  if (b.briefing && typeof b.briefing === 'object') p.briefing = validarBriefing({ ...p.briefing, ...(b.briefing as Record<string, unknown>) });
  if (Array.isArray(b.variacoes)) {
    const novas = new Map((b.variacoes as Partial<Variacao>[]).map((v) => [v.id, v]));
    p.variacoes = p.variacoes.filter((v) => novas.has(v.id)).map((v) => { const n = novas.get(v.id)!; return { ...v, titulo: texto(n.titulo ?? v.titulo, 60), texto: String(n.texto ?? v.texto).trim().slice(0, 600), descricao: texto(n.descricao ?? v.descricao, 60) }; });
    if (!p.variacoes.length) throw new TrafegoError('A campanha precisa de pelo menos um anúncio.');
  }
  anota(p, quem, 'Textos revisados');
  await gravarPlano(p);
  await atualizarCampanha(p, {});
  return p;
}

/** Mantém a campanha do funil de aquisição (link rastreado, custo por etapa) igual ao plano. */
async function atualizarCampanha(p: Plano, extra: Partial<Campanha>) {
  if (!p.campanhaId) return;
  const c = (await listarCampanhas(true)).find((x) => x.id === p.campanhaId);
  if (!c) return;
  await salvarCampanha({ ...c, nome: p.nome, mensagem: p.mensagemWhats, anuncios: p.variacoes.map((v) => v.titulo), ...extra });
  limparCacheCustos();
}

export async function aprovarPlano(id: string, quem: string): Promise<Plano> {
  const p = await exigirPlano(id);
  if (p.status !== 'rascunho') return p;
  const ruins = conferirPlano(p).filter((a) => a.nivel === 'bloqueia');
  if (ruins.length) throw new TrafegoError(`Antes de aprovar, corrija: ${ruins[0].onde}, "${ruins[0].trecho}". ${ruins[0].motivo}`);
  if (!p.campanhaId) {
    const todas = await listarCampanhas(true);
    const c: Campanha = { id: novaId(), nome: p.nome, codigo: gerarCodigo(p.nome, todas.map((x) => x.codigo)), canal: 'meta', status: 'pausada', inicio: diaBelem(new Date()), mensagem: p.mensagemWhats, anuncios: p.variacoes.map((v) => v.titulo), observacao: 'Criada em Automações de tráfego.', criadoEm: new Date().toISOString(), criadoPor: quem };
    await salvarCampanha(c); limparCacheCustos();
    p.campanhaId = c.id; p.codigo = c.codigo;
  }
  p.status = 'aprovado';
  anota(p, quem, `Aprovada. Código ${p.codigo} no funil de aquisição`);
  await gravarPlano(p);
  return p;
}

export async function porImagem(id: string, variacaoId: string, base64: string, quem: string): Promise<Plano> {
  if (!meta.metaPublica()) throw new TrafegoError('Conecte a Meta antes de enviar as imagens.', 409);
  if (!/^[A-Za-z0-9+/=]{100,}$/.test(base64)) throw new TrafegoError('Imagem inválida.');
  const p = await exigirPlano(id), v = p.variacoes.find((x) => x.id === variacaoId);
  if (!v) throw new TrafegoError('Anúncio não encontrado.', 404);
  if (v.metaCriativoId) throw new TrafegoError('Este anúncio já foi publicado.', 409);
  v.imagemHash = await meta.enviarImagem(base64);
  anota(p, quem, `Imagem do anúncio "${v.titulo}" enviada`);
  await gravarPlano(p);
  return p;
}

/** Uma ação por vez em cada campanha (duas pessoas clicando junto criariam tudo em dobro na Meta). */
async function comTrava<T>(id: string, fn: () => Promise<T>): Promise<T> {
  if (estadoAtivo() && !(await travaCurta(`trafego:plano:${id}`, 20_000))) throw new TrafegoError('Já há uma ação em andamento nesta campanha. Aguarde alguns segundos.', 409);
  return fn();
}

export const publicarPlano = (id: string, quem: string) => comTrava(id, async () => {
  const p = await exigirPlano(id), c = await lerConfig();
  if (p.status !== 'aprovado') throw new TrafegoError(p.status === 'rascunho' ? 'Aprove os textos antes de publicar.' : 'Esta campanha já foi publicada.', 409);
  const falta = checklist(p, c).filter((i) => !i.ok);
  if (falta.length) throw new TrafegoError(`Falta: ${falta.map((i) => i.texto.toLowerCase()).join('; ')}.`, 409);
  const campanha = (await listarCampanhas(true)).find((x) => x.id === p.campanhaId);
  if (!campanha) throw new TrafegoError('A campanha do funil de aquisição não foi encontrada.', 404);
  await meta.publicar(p, rodape(c), textoWhats(campanha), () => gravarPlano(p));
  p.status = 'publicado';
  anota(p, quem, 'Publicada na Meta, pausada');
  await gravarPlano(p);
  return p;
});

const gastoDoMes = async (planos: Plano[], hoje: string) => {
  const ids = new Set(planos.flatMap(idsDoPlano));
  return ids.size && meta.metaLe() ? (await meta.gastos(`${hoje.slice(0, 8)}01`, hoje)).filter((g) => ids.has(g.anuncioId)).reduce((t, g) => t + g.gasto, 0) : 0;
};

export const ativarPlano = (id: string, quem: string) => comTrava(id, async () => {
  const p = await exigirPlano(id), [c, planos] = await Promise.all([lerConfig(), listarPlanos()]);
  if (!p.meta?.campanhaId || !['publicado', 'pausado'].includes(p.status)) throw new TrafegoError('Publique a campanha antes de ativar.', 409);
  if (c.tetoDia === null || c.tetoMes === null) throw new TrafegoError('Defina o teto de gasto antes de ativar.', 409);
  const total = verbaNoAr(planos) + p.briefing.orcamentoDia;
  if (total > c.tetoDia) throw new TrafegoError(`Passaria do teto por dia: ficaria em ${brl(total)} e o limite é ${brl(c.tetoDia)}.`, 409);
  const gasto = await gastoDoMes(planos, diaBelem(new Date()));
  if (gasto >= c.tetoMes) throw new TrafegoError(`O teto do mês já foi usado (${brl(gasto)} de ${brl(c.tetoMes)}).`, 409);
  await meta.ligar(p);
  const primeira = !p.ativadoEm;
  p.status = 'ativo'; p.ativadoEm ??= new Date().toISOString();
  anota(p, quem, `No ar, ${brl(p.briefing.orcamentoDia)} por dia`);
  await gravarPlano(p);
  await atualizarCampanha(p, { status: 'ativa', ...(primeira ? { inicio: diaBelem(new Date()) } : {}) });
  return p;
});

/** Sem trava de propósito: parar o gasto nunca espera, e pausar duas vezes não faz mal. */
export async function pausarPlano(id: string, quem: string, motivo = ''): Promise<Plano> {
  const p = await exigirPlano(id);
  if (p.status !== 'ativo') return p;
  if (p.meta?.campanhaId) await meta.pausar(p);
  p.status = 'pausado';
  anota(p, quem, `Pausada${motivo ? `: ${motivo}` : ''}`);
  await gravarPlano(p);
  await atualizarCampanha(p, { status: 'pausada' });
  return p;
}

export async function arquivarPlano(id: string, quem: string): Promise<void> {
  const p = await exigirPlano(id);
  if (p.status === 'ativo') throw new TrafegoError('Pause a campanha antes de arquivar.', 409);
  p.status = 'arquivado';
  anota(p, quem, 'Arquivada');
  await gravarPlano(p);
  await atualizarCampanha(p, { status: 'encerrada' });
}

// ------------------------------------------------------------------------------------------------ rodada da IA

async function executar(d: Decisao, quem: string): Promise<void> {
  const a = d.acao;
  if (!a) return;
  if (a.tipo === 'pausar') { await pausarPlano(a.planoId, quem, d.motivo); return; }
  await comTrava(a.planoId, async () => {
    const p = await exigirPlano(a.planoId), [c, planos] = await Promise.all([lerConfig(), listarPlanos()]);
    if (p.status !== 'ativo') throw new TrafegoError('A campanha não está mais no ar.', 409);
    if (p.briefing.orcamentoDia !== a.de) throw new TrafegoError('A verba mudou depois desta decisão. Analise de novo.', 409);
    if (a.para > a.de && (c.tetoDia === null || verbaNoAr(planos) - a.de + a.para > c.tetoDia)) throw new TrafegoError('Passaria do teto por dia.', 409);
    await meta.mudarVerba(p, a.para);
    p.briefing.orcamentoDia = a.para; p.verbaMudouEm = new Date().toISOString();
    anota(p, quem, `Verba de ${brl(a.de)} para ${brl(a.para)} por dia`);
    await gravarPlano(p);
  });
}

const fechar = (d: Decisao, status: Decisao['status'], quem: string, erro?: string) => Object.assign(d, { status, fechadaEm: new Date().toISOString(), fechadaPor: quem, erro });

/** Limites que valem em qualquer modo: fim da campanha e teto do mês. */
async function vigiarLimites(c: Config, planos: Plano[], agora: Date): Promise<string[]> {
  const feitos: string[] = [];
  for (const p of noAr(planos)) if ((diasDesde(p.ativadoEm, agora) ?? 0) >= p.briefing.dias) { await pausarPlano(p.id, 'IA de tráfego', `chegou aos ${p.briefing.dias} dias`); p.status = 'pausado'; feitos.push(p.nome); }
  if (c.tetoMes !== null && noAr(planos).length && (await gastoDoMes(planos, diaBelem(agora))) >= c.tetoMes)
    for (const p of noAr(planos)) { await pausarPlano(p.id, 'IA de tráfego', `teto do mês (${brl(c.tetoMes)})`); p.status = 'pausado'; feitos.push(p.nome); }
  return feitos;
}

export async function rodada(quem: string, agora = new Date()): Promise<{ pulou?: string; novas?: number; pendentes?: number; executadas?: number }> {
  if (estadoAtivo() && !(await travaCurta('trafego:rodada', 60_000))) return { pulou: 'Já há uma análise em andamento.' };
  const c = await lerConfig(), planos = await listarPlanos();
  const parados = await vigiarLimites(c, planos, agora).catch((e: Error) => { evt('erro', { mensagem: `tráfego, limites: ${e.message.slice(0, 160)}` }); return [] as string[]; });
  if (c.modo === 'desligado') return { pulou: 'A IA de tráfego está desligada.' };

  const [n, bi] = await Promise.all([numeros(agora, planos), montarBI('30d', 'real').catch(() => null)]);
  const tot = n.linhas.reduce((t, l) => ({ p: t.p + l.pessoas, a: t.a + l.agendaram }), { p: 0, a: 0 });
  const folga = Math.max(0, (c.tetoDia ?? 0) - verbaNoAr(planos));
  const propostas: Proposta[] = n.linhas.flatMap((l) => avaliarLinha(l, c, tot.p > l.pessoas ? ((tot.a - l.agendaram) / (tot.p - l.pessoas)) * 100 : 0, folga));
  const demanda = (bi as { demanda?: { termos?: { nome: string; n: number }[]; naoEncontrados?: { nome: string; n: number }[] } } | null)?.demanda;
  if (demanda) propostas.push(...avaliarDemanda(demanda.termos ?? [], demanda.naoEncontrados ?? [], [...n.linhas.map((l) => l.nome), ...planos.map((p) => p.briefing.servico)], c));

  const diario = await lerDiario(), antes = new Set(diario.decisoes.map((d) => d.id));
  diario.decisoes = juntar(diario.decisoes, propostas, agora, () => randomUUID().slice(0, 12));
  let executadas = parados.length;
  if (c.modo === 'autonomo') for (const d of diario.decisoes.filter((x) => x.status === 'pendente' && x.acao)) {
    try { await executar(d, 'IA de tráfego'); fechar(d, 'executada', 'IA de tráfego'); executadas++; }
    catch (e) { Object.assign(d, { status: 'erro', erro: (e as Error).message }); }
  }
  // o gasto da Meta alimenta o custo por etapa das campanhas criadas aqui
  const dm = n.meta.dados;
  if (dm) for (const p of planos) {
    const ids = new Set(idsDoPlano(p));
    if (!ids.size || !p.ativadoEm || (diasDesde(p.ativadoEm, agora) ?? 99) > 29) continue;
    await atualizarCampanha(p, { investimento: Math.round(dm.gastos.filter((g) => ids.has(g.anuncioId)).reduce((t, g) => t + g.gasto, 0) * 100) / 100 }).catch(() => undefined);
  }
  const novas = diario.decisoes.filter((d) => !antes.has(d.id)).length;
  diario.ultima = { quando: agora.toISOString(), linhas: n.linhas.length, novas, executadas, ...(n.meta.aviso ? { aviso: n.meta.aviso } : {}) };
  await gravarDiario(diario);
  evt('trafego', { quem, anuncios: n.linhas.length, novas, executadas, modo: c.modo });
  return { novas, executadas, pendentes: diario.decisoes.filter((d) => d.status === 'pendente').length };
}

export async function decidir(id: string, aprovar: boolean, quem: string): Promise<Decisao> {
  const diario = await lerDiario(), d = diario.decisoes.find((x) => x.id === id);
  if (!d) throw new TrafegoError('Esta decisão não existe mais.', 404);
  if (d.status !== 'pendente' && d.status !== 'erro') return d;
  try { if (aprovar) await executar(d, quem); fechar(d, aprovar ? 'executada' : 'dispensada', quem); }
  catch (e) { Object.assign(d, { status: 'erro', erro: (e as Error).message }); await gravarDiario(diario); throw e; }
  await gravarDiario(diario);
  return d;
}

/** Testa a conexão com a Meta (só leitura). */
export async function testarMeta() {
  if (!meta.metaLe()) throw new TrafegoError('Faltam as variáveis da Meta no servidor.', 409);
  const c = await meta.contaDeAnuncios();
  return { nome: c.name, moeda: c.currency, ativa: c.account_status === 1 };
}
