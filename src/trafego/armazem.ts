import { sbGravar, sbLer, supabaseConfigurado } from '../lib/supabase.js';
import { T_CAMPANHAS } from '../aquisicao/campanhas.js';
import { configPadrao, REGRAS } from './motor.js';
import type { Config, Decisao, Linha, Plano } from './tipos.js';

/**
 * Onde as automações de tráfego ficam gravadas: a mesma tabela das campanhas (aquisicao_campanhas, jsonb), com o id começando em
 * "trafego:" (listarCampanhas ignora essas linhas). Assim não precisa de SQL novo. Sem Supabase (máquina local), fica na memória.
 */
const PREFIXO = 'trafego:';
const memoria = new Map<string, unknown>();
// campos que o leitor antigo de campanhas espera em toda linha da tabela
const base = { codigo: '', criadoEm: '2026-12-08T00:00:00.000Z' };

async function ler<T>(chave: string): Promise<T | undefined> {
  if (!supabaseConfigurado()) return memoria.has(chave) ? (structuredClone(memoria.get(chave)) as T) : undefined;
  return (await sbLer<{ dados: T }>(T_CAMPANHAS, { filtro: { id: `eq.${PREFIXO}${chave}` } }))[0]?.dados;
}
async function gravar(chave: string, dados: object) {
  if (!supabaseConfigurado()) { memoria.set(chave, structuredClone(dados)); return; }
  await sbGravar(T_CAMPANHAS, [{ id: PREFIXO + chave, dados: { ...base, ...dados } }], 'id');
}

export async function lerConfig(): Promise<Config> {
  const p = configPadrao(), g = await ler<Partial<Config>>('config');
  if (!g) return p;
  const regras = { ...p.regras };
  for (const r of REGRAS) { const x = g.regras?.[r.id]; if (x) regras[r.id] = { ativa: x.ativa !== false, valor: Number.isFinite(x.valor) ? x.valor : r.padrao }; }
  return { ...p, ...g, regras, identificacao: { ...p.identificacao, ...g.identificacao } };
}
export const gravarConfig = (c: Config) => gravar('config', c);

export type Diario = { decisoes: Decisao[]; ultima: { quando: string; linhas: number; novas: number; executadas: number; aviso?: string } | null };
export async function lerDiario(): Promise<Diario> {
  const g = await ler<Partial<Diario>>('diario');
  return { decisoes: g?.decisoes ?? [], ultima: g?.ultima ?? null };
}
export const gravarDiario = (d: Diario) => gravar('diario', d);

/** Última conta feita dos números (o funil de 30 dias leva uns 20 s numa instância fria): a tela abre com ela e atualiza em seguida. */
export type Total = { pessoas: number; agendaram: number; pagaram: number; receita: number };
export type Foto = { em: string; periodo: { de: string; ate: string }; total: Total; gasto: number | null; linhas: Linha[]; aviso: string | null };
export const lerFoto = () => ler<Foto>('foto');
export const gravarFoto = (f: Foto) => gravar('foto', f);

export async function listarPlanos(): Promise<Plano[]> {
  const lista = supabaseConfigurado()
    ? (await sbLer<{ dados: Plano }>(T_CAMPANHAS, { filtro: { id: `like.${PREFIXO}plano:*` }, ordem: 'id' })).map((l) => l.dados)
    : [...memoria].filter(([k]) => k.startsWith('plano:')).map(([, v]) => structuredClone(v) as Plano);
  return lista.filter((p) => p.status !== 'arquivado').sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}
export const lerPlano = (id: string) => ler<Plano>(`plano:${id}`);
export const gravarPlano = (p: Plano) => gravar(`plano:${p.id}`, p);
