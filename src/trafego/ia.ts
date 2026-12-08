import { randomUUID } from 'node:crypto';
import { env } from '../lib/env.js';
import { evt } from '../lib/log.js';
import { conferirTexto, LIMITES_TEXTO } from './conformidade.js';
import type { Briefing, Variacao } from './tipos.js';

/**
 * A redatora: a partir do briefing e dos números reais do funil, escreve a campanha inteira. Só recebe dado somado (nunca nome,
 * telefone ou conversa de paciente). Tudo o que ela escreve passa pela conferência do CFM e da Meta; o que reprova volta uma vez
 * para ela corrigir. Se a IA não responder, sai um modelo pronto, para ninguém ficar travado.
 */
export type Criacao = { nome: string; estrategia: string; publico: string; idadeMin: number; idadeMax: number; variacoes: Variacao[]; saudacao: string; mensagemWhats: string; palavras: string[]; negativas: string[]; autor: string };

const txt = { type: 'string' } as const;
const lista = { type: 'array', items: txt } as const;
const ESQUEMA = {
  type: 'object', additionalProperties: false,
  required: ['nome', 'estrategia', 'publico', 'idadeMin', 'idadeMax', 'variacoes', 'saudacao', 'mensagemWhats', 'palavras', 'negativas'],
  properties: {
    nome: txt, estrategia: txt, publico: txt, idadeMin: { type: 'integer' }, idadeMax: { type: 'integer' },
    variacoes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['angulo', 'titulo', 'texto', 'descricao', 'arte'], properties: { angulo: txt, titulo: txt, texto: txt, descricao: txt, arte: txt } } },
    saudacao: txt, mensagemWhats: txt, palavras: lista, negativas: lista,
  },
};

const SISTEMA = `Você é gestor de tráfego sênior, especialista em clínicas populares brasileiras. Escreve campanhas de clique para o WhatsApp da Clinex, clínica em Belém do Pará. O objetivo é consulta ou exame agendado e pago, não curtida.

Entregue em JSON, em português do Brasil:
- nome: nome curto da campanha (até 40 letras).
- estrategia: 2 ou 3 frases, linguagem simples, explicando a aposta e por quê, usando os números recebidos quando ajudarem.
- publico: 1 frase dizendo para quem é. idadeMin e idadeMax entre 18 e 65.
- variacoes: exatamente 4 anúncios com ângulos bem diferentes (por exemplo preço direto, facilidade de marcar, perto de casa, orientação de saúde). Cada um com angulo (2 a 4 palavras), titulo (até ${LIMITES_TEXTO.titulo} letras), texto (até 350 letras, frases curtas, termina chamando para o WhatsApp), descricao (até ${LIMITES_TEXTO.descricao} letras) e arte (o que a imagem mostra, sem paciente identificável, sem antes e depois, sem texto pequeno).
- saudacao: mensagem que a pessoa vê ao abrir o WhatsApp (até 120 letras).
- mensagemWhats: o que já vem escrito para ela enviar (até 90 letras, em primeira pessoa).
- palavras: 10 buscas de Google com intenção de marcar. negativas: 6 palavras a excluir.

Regras que reprovam o anúncio (CFM 2.336/2023 e Meta):
- nunca prometer, garantir ou insinuar resultado ou cura; nada de "sem dor", "definitivo", "100%".
- nunca "melhor", "único", "referência", "líder", "excelência", "mais completa".
- nunca medo, urgência exagerada, milagre, novidade revolucionária.
- nunca grátis, sorteio, brinde, prêmio, leve X pague Y.
- nunca afirmar ou insinuar a saúde de quem lê ("você sofre de", "sua diabetes"). Fale do serviço, não da doença da pessoa.
- preço: só o informado no briefing, escrito igual. Sem preço no briefing, não cite valor nenhum.
- unidade: só cite a que estiver em Unidades. Com uma só, não fale em "unidades" no plural nem em escolher a mais perto.
- não diga "especialista", "atendimento rápido", "sem fila" nem "atendimento de qualidade".
- não invente médico, especialidade, horário, convênio, parcelamento, endereço nem prazo de resultado.
- sem travessão, no máximo 1 emoji por anúncio.`;

function pedido(b: Briefing, contexto: string, correcao?: string): string {
  const preco = b.preco === null ? 'não informado (não cite valor)' : b.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(',00', '');
  return [`Serviço: ${b.servico}`, `Preço: ${preco}`, `Unidades onde é atendido: ${b.unidades.join(' e ')}`, `Público pedido: ${b.genero === 'todos' ? 'todos os gêneros' : b.genero}, ${b.idadeMin} a ${b.idadeMax} anos`, b.diferenciais ? `O que a clínica quer destacar: ${b.diferenciais}` : '', '', 'Números reais da clínica (30 dias):', contexto, correcao ? `\nA versão anterior foi reprovada. Corrija estes pontos e devolva tudo de novo:\n${correcao}` : ''].filter((x) => x !== '').join('\n');
}

type Bruta = Omit<Criacao, 'autor' | 'variacoes'> & { variacoes: Omit<Variacao, 'id'>[] };

async function perguntar(usuario: string): Promise<{ dados: Bruta; modelo: string }> {
  const prazo = AbortSignal.timeout(45_000);
  if (env.openaiKey) {
    const modelo = process.env.TRAFEGO_MODELO ?? env.iaModeloOpenai;
    const r = await fetch(`${env.openaiBase}/chat/completions`, { method: 'POST', signal: prazo, headers: { Authorization: `Bearer ${env.openaiKey}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: modelo, messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: usuario }], temperature: 0.7, response_format: { type: 'json_schema', json_schema: { name: 'campanha', strict: true, schema: ESQUEMA } } }) });
    if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    return { dados: JSON.parse(j.choices?.[0]?.message?.content ?? '{}') as Bruta, modelo };
  }
  if (env.anthropicKey) {
    const r = await fetch(`${env.anthropicBase}/v1/messages`, { method: 'POST', signal: prazo, headers: { 'x-api-key': env.anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: env.model, max_tokens: 4000, system: SISTEMA, messages: [{ role: 'user', content: usuario }], tools: [{ name: 'campanha', description: 'Entrega a campanha pronta.', input_schema: ESQUEMA }], tool_choice: { type: 'tool', name: 'campanha' } }) });
    if (!r.ok) throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = (await r.json()) as { content?: { type: string; input?: unknown }[] };
    const uso = j.content?.find((c) => c.type === 'tool_use');
    if (!uso) throw new Error('a IA não devolveu a campanha');
    return { dados: uso.input as Bruta, modelo: env.model };
  }
  throw new Error('nenhuma IA configurada');
}

const limpa = (t: unknown, max: number) => String(t ?? '').replace(/\s*[—–]\s*/g, ', ').trim().slice(0, max);
const idade = (v: unknown, padrao: number) => { const n = Math.round(Number(v)); return n >= 18 && n <= 65 ? n : padrao; };

function arrumar(d: Bruta, b: Briefing, autor: string): Criacao {
  const variacoes = (d.variacoes ?? []).slice(0, 4).map((v) => ({ id: randomUUID().slice(0, 8), angulo: limpa(v.angulo, 40), titulo: limpa(v.titulo, 60), texto: limpa(v.texto, LIMITES_TEXTO.texto), descricao: limpa(v.descricao, 60), arte: limpa(v.arte, 400) })).filter((v) => v.titulo && v.texto);
  if (!variacoes.length) throw new Error('a IA não escreveu nenhum anúncio');
  const min = idade(d.idadeMin, b.idadeMin), max = idade(d.idadeMax, b.idadeMax);
  const arr = (x: unknown, n: number) => (Array.isArray(x) ? x : []).map((y) => limpa(y, 60)).filter(Boolean).slice(0, n);
  return { nome: limpa(d.nome, 60) || b.servico, estrategia: limpa(d.estrategia, 600), publico: limpa(d.publico, 300), idadeMin: Math.min(min, max), idadeMax: Math.max(min, max), variacoes, saudacao: limpa(d.saudacao, 160), mensagemWhats: limpa(d.mensagemWhats, 120), palavras: arr(d.palavras, 12), negativas: arr(d.negativas, 10), autor };
}

const reprovados = (c: Criacao, b: Briefing) => [...c.variacoes.flatMap((v, i) => conferirTexto(`${v.titulo}\n${v.texto}\n${v.descricao}`, `anúncio ${i + 1}`, b.preco, b.unidades)), ...conferirTexto(`${c.saudacao}\n${c.mensagemWhats}`, 'WhatsApp', b.preco, b.unidades)].filter((a) => a.nivel === 'bloqueia');

/** Sem IA: um conjunto honesto de anúncios, já dentro das regras. */
export function modeloPronto(b: Briefing): Criacao {
  const s = b.servico.trim(), un = b.unidades.map((u) => `no ${u}`).join(' e ');
  const valor = b.preco === null ? '' : b.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(',00', '').replace(/ /g, ' ');
  const v = (angulo: string, titulo: string, texto: string, descricao: string, arte: string): Variacao => ({ id: randomUUID().slice(0, 8), angulo, titulo, texto, descricao, arte });
  return {
    nome: s.slice(0, 40), autor: 'modelo pronto', publico: `Pessoas de ${b.idadeMin} a ${b.idadeMax} anos em até ${b.raioKm} km.`, idadeMin: b.idadeMin, idadeMax: b.idadeMax,
    estrategia: 'Quatro ângulos simples para descobrir qual traz mais agendamento. A IA não respondeu agora, então este é um modelo pronto: revise os textos antes de publicar.',
    variacoes: [
      v(valor ? 'Preço direto' : 'Direto ao ponto', valor ? `${s} por ${valor}` : `${s} na Clinex`, `${s} na Clinex${valor ? ` por ${valor}` : ''}. Atendimento ${un}. Chame no WhatsApp e marque o seu horário.`, 'Marque pelo WhatsApp', `Fachada ou recepção da clínica, com o nome do serviço${valor ? ' e o valor' : ''} em destaque.`),
      v('Fácil de marcar', `Marque ${s} pelo WhatsApp`, `Marque sem sair de casa: mande uma mensagem e escolha o horário. ${s} na Clinex, ${un}.`, 'Resposta no WhatsApp', 'Mão segurando um celular com uma conversa, fundo claro.'),
      v('Perto de você', `${s} perto de você`, `${s} com hora marcada, ${un}, em Belém. Chame no WhatsApp para ver os horários.`, b.unidades.join(' e '), `Mapa simples de Belém com a Clinex marcada ${un}.`),
      v('Cuidar da rotina', 'Coloque sua saúde em dia', `Reserve um tempo para o seu cuidado. ${s} na Clinex, com atendimento ${un}. Mande uma mensagem e marque.`, 'Chame no WhatsApp', 'Equipe da clínica sorrindo na recepção.'),
    ],
    saudacao: 'Olá! Que bom ter você aqui. Como podemos ajudar?', mensagemWhats: `Olá! Quero marcar ${s.toLowerCase()}.`,
    palavras: [`${s} belem`, ...b.unidades.map((u) => `${s} ${u}`), `${s} particular belem`, `marcar ${s}`, `${s} perto de mim`].map((x) => x.toLowerCase()), negativas: ['vaga', 'emprego', 'curso', 'sus', 'salario', 'concurso'],
  };
}

export async function criarCampanha(b: Briefing, contexto: string): Promise<Criacao> {
  try {
    const r = await perguntar(pedido(b, contexto));
    let c = arrumar(r.dados, b, r.modelo);
    const ruins = reprovados(c, b);
    if (ruins.length) {
      const r2 = await perguntar(pedido(b, contexto, ruins.map((a) => `- ${a.onde}: "${a.trecho}". ${a.motivo}`).join('\n'))).catch(() => null);
      if (r2) { const c2 = arrumar(r2.dados, b, r2.modelo); if (reprovados(c2, b).length < ruins.length) c = c2; }
    }
    return c;
  } catch (e) {
    evt('erro', { mensagem: `tráfego, IA: ${(e as Error).message.slice(0, 160)}` });
    return modeloPronto(b);
  }
}
