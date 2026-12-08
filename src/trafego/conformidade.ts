import type { Config, Plano, Variacao } from './tipos.js';

/**
 * Conferência dos textos antes de qualquer anúncio ir ao ar.
 *  - Resolução CFM 2.336/2023 (publicidade médica), lida no texto oficial em 08/12/2026: arts. 5º, 9º, 11 e 14.
 *  - Política da Meta: o anúncio não pode afirmar nem insinuar a condição de saúde de quem vê.
 * "bloqueia" impede a publicação; "aviso" só pede atenção. É uma rede de segurança: não substitui a Codame do CRM.
 */
export type Achado = { nivel: 'bloqueia' | 'aviso'; onde: string; trecho: string; motivo: string; base: string };

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const DOENCA = '(diabet|hipertens|pressao alta|cancer|tumor|depress|ansied|obes|sobrepeso|acima do peso|impoten|infertil|hiv|ist\\b|acne|calvicie|queda de cabelo|hemorroid|dor\\b|dores|doenc|problema)';
type Regra = { re: RegExp; nivel: Achado['nivel']; motivo: string; base: string };
const REGRAS: Regra[] = [
  { re: /\bgarant(?:a|e|ia|ias|ir|imos|id[oa]s?)\b(?! (?:ja )?(?:(?:o|a) )?(?:seu |sua )?(?:horario|vaga|consulta|agendamento|lugar|exame))|\bcem por cento\b|\b100 ?%|\bcura(?:r|mos|do|da)?\b|\bsem (?:dor|riscos?)\b|\bresultados? (?:imediat|rapid|cert|comprovad)|\bdefinitiv[oa]s?\b|\beliminar? de vez\b/, nivel: 'bloqueia', motivo: 'Promete ou insinua resultado.', base: 'CFM 2.336/2023, art. 11, XII' },
  { re: /\b(?:o|a|os|as) melhor(?:es)?\b|\bmelhor (?:clinica|medic|especialista|equipe|atendimento|preco)|\bnumero (?:1|um)\b|\bn[ºo°.]{1,2} ?1\b|\b(?:a|o) unic[oa]\b|\bunic[oa] (?:clinica|em belem|da regiao)|\blider(?:es)? (?:em|de|no)\b|\breferencia (?:em|no|na)\b|\bmais (?:completa|moderna|avancada|renomad[oa])|\brenomad[oa]s?\b|\bexcelencia\b/, nivel: 'bloqueia', motivo: 'Autopromoção: dá à clínica ou ao médico qualidade privilegiada.', base: 'CFM 2.336/2023, art. 11, XVI e § 3º' },
  { re: /\bmilagr|\brevolucionari|\bextraordinari|\bsegredo\b|\bformula magica\b|\binacreditavel\b/, nivel: 'bloqueia', motivo: 'Conteúdo sensacionalista ou inverídico.', base: 'CFM 2.336/2023, art. 11, § 5º' },
  { re: /\bantes que seja tarde|\bpode (?:te )?matar\b|\brisco de morte\b|\bmata em silencio\b|\binimigo silencioso\b|\bassassin[oa] silencios|\bnao espere piorar\b|\bperigo\b/, nivel: 'bloqueia', motivo: 'Provoca medo ou insegurança.', base: 'CFM 2.336/2023, art. 11, § 2º, e' },
  { re: /\bgratis\b|\bgratuit[oa]s?\b|\bde graca\b|\bsem custo\b|\bconsulta free\b/, nivel: 'bloqueia', motivo: 'Anuncia serviço médico gratuito.', base: 'CFM 2.336/2023, art. 11, § 4º, c' },
  { re: /\bsorteio|\bbrindes?\b|\bpremio|\bganhe\b|\bleve \d|\bcompre \d|\bna compra de\b|\bindique e ganhe\b|\bconsorcio\b/, nivel: 'bloqueia', motivo: 'Vincula a oferta a prêmio, brinde, venda casada ou consórcio. Desconto simples é permitido.', base: 'CFM 2.336/2023, art. 9º, VIII e art. 11, X' },
  { re: /\bantes e depois\b|\bantes\/depois\b/, nivel: 'bloqueia', motivo: 'Antes e depois exige texto educativo, conjunto de casos e paciente sem identificação: não cabe num anúncio.', base: 'CFM 2.336/2023, art. 14' },
  { re: new RegExp(`\\bvoce (?:tem|sofre|esta com|convive com|sente)\\b.{0,25}${DOENCA}|\\bsofre (?:com|de)\\b|\\bsu[ao]s? ${DOENCA}|\\besta (?:gord|acima do peso)`), nivel: 'bloqueia', motivo: 'Afirma ou insinua a condição de saúde de quem vê o anúncio.', base: 'Política da Meta: atributos pessoais' },
  { re: /\bdepoiment|\bveja o que (?:nossos|os) pacientes\b/, nivel: 'aviso', motivo: 'Depoimento de paciente precisa ser sóbrio, sem adjetivos de superioridade nem promessa.', base: 'CFM 2.336/2023, art. 14' },
  { re: /\bespecialistas?\b/, nivel: 'aviso', motivo: 'Só diga "especialista" se o médico tiver o RQE da especialidade.', base: 'CFM 2.336/2023, art. 11, I' },
  { re: /\bultimas vagas\b|\bso hoje\b|\bcorra\b|\bimperdivel\b/, nivel: 'aviso', motivo: 'Urgência exagerada pode ser lida como sensacionalismo e a Meta costuma reprovar.', base: 'CFM 2.336/2023, art. 11, XVI' },
];

const PRECO = /r\$ ?(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{1,2})?)/g;
const numeroBR = (t: string) => Number(t.replace(/\./g, '').replace(',', '.'));

const UNIDADES: [string, RegExp][] = [['Guamá', /\bguama\b/], ['Telégrafo', /\btelegrafo\b/]];
/** Regra da clínica: nunca dizer que um serviço é atendido numa unidade sem confirmação. */
function conferirUnidades(t: string, onde: string, unidades: string[]): Achado[] {
  const base = 'Regra da clínica: unidade só com confirmação no Clinilink', out: Achado[] = [];
  for (const [nome, re] of UNIDADES) if (!unidades.includes(nome) && re.test(t)) out.push({ nivel: 'bloqueia', onde, trecho: nome, motivo: 'Esta unidade não foi marcada para este serviço.', base });
  const m = unidades.length < 2 ? /\b(?:nas |em |as )?(?:duas|2) unidades\b|\b(?:escolha|qualquer) (?:a |uma )?unidade\b|\bunidade mais (?:perto|proxima)\b|\bnossas unidades\b|\bambas as unidades\b/.exec(t) : null;
  if (m) out.push({ nivel: 'bloqueia', onde, trecho: m[0], motivo: 'Dá a entender que há mais de uma unidade para este serviço.', base });
  return out;
}

/** Confere um texto. `preco` é o valor informado por uma pessoa no briefing: qualquer outro preço é bloqueado. `unidades`: onde o serviço é atendido. */
export function conferirTexto(texto: string, onde: string, preco: number | null, unidades?: string[]): Achado[] {
  const t = semAcento(texto), out: Achado[] = unidades ? conferirUnidades(t, onde, unidades) : [];
  for (const r of REGRAS) { const m = r.re.exec(t); if (m) out.push({ nivel: r.nivel, onde, trecho: m[0].trim(), motivo: r.motivo, base: r.base }); }
  for (const m of t.matchAll(PRECO)) if (preco === null || Math.abs(numeroBR(m[1]) - preco) > 0.005) out.push({ nivel: 'bloqueia', onde, trecho: m[0], motivo: preco === null ? 'O texto traz preço, mas nenhum foi informado na campanha.' : 'O preço do texto é diferente do informado na campanha.', base: 'Propaganda enganosa (CDC, art. 37)' });
  return out;
}

export const LIMITES_TEXTO = { titulo: 40, descricao: 30, texto: 600 } as const;

export function conferirVariacao(v: Variacao, preco: number | null, rotulo: string, unidades?: string[]): Achado[] {
  const out = [...conferirTexto(v.titulo, `${rotulo}, título`, preco, unidades), ...conferirTexto(v.texto, `${rotulo}, texto`, preco, unidades), ...conferirTexto(v.descricao, `${rotulo}, descrição`, preco, unidades)];
  if (!v.titulo.trim() || !v.texto.trim()) out.push({ nivel: 'bloqueia', onde: rotulo, trecho: '', motivo: 'Falta o título ou o texto.', base: 'Anúncio incompleto' });
  if (v.titulo.length > LIMITES_TEXTO.titulo) out.push({ nivel: 'aviso', onde: `${rotulo}, título`, trecho: `${v.titulo.length} letras`, motivo: `Acima de ${LIMITES_TEXTO.titulo} letras a Meta corta o título no celular.`, base: 'Formato' });
  return out;
}

export const conferirPlano = (p: Plano): Achado[] => [
  ...p.variacoes.flatMap((v, i) => conferirVariacao(v, p.briefing.preco, `Anúncio ${i + 1}`, p.briefing.unidades)),
  ...conferirTexto(p.saudacao, 'Saudação do WhatsApp', p.briefing.preco, p.briefing.unidades),
  ...conferirTexto(p.mensagemWhats, 'Mensagem do WhatsApp', p.briefing.preco, p.briefing.unidades),
];

/** O que falta para identificar a clínica nos anúncios (art. 5º). Vazio = completo. */
export function faltaIdentificacao(c: Config): string[] {
  const i = c.identificacao;
  return [[i.clinica, 'nome da clínica'], [i.registroCrm, 'registro da clínica no CRM'], [i.diretor, 'nome do diretor técnico'], [i.crmDiretor, 'CRM do diretor técnico']].filter(([v]) => !String(v).trim()).map(([, n]) => n);
}

/** Linha obrigatória no fim de todo anúncio. */
export function rodape(c: Config): string {
  const i = c.identificacao;
  return `${i.clinica} · ${i.registroCrm} | Diretor técnico: ${i.diretor}, médico, ${i.crmDiretor}${i.rqeDiretor ? `, ${i.rqeDiretor}` : ''}`;
}
