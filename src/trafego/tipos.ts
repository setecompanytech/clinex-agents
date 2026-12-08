/**
 * Automações de tráfego (pedido do usuário em 08/12/2026): a IA que cria e gere as campanhas da clínica.
 * O que a diferencia de um gerenciador de anúncios: ela decide pelo que acontece DEPOIS do clique (agendou, pagou, foi atendido no
 * Clinilink), não por clique ou curtida.
 */

/** desligado: não analisa nem age. aprovacao: analisa e propõe, uma pessoa aprova. autonomo: executa sozinha, dentro dos limites. */
export type Modo = 'desligado' | 'aprovacao' | 'autonomo';

export type RegraId = 'sem_resultado' | 'caro' | 'escalar' | 'cansaco' | 'atendimento' | 'destaque' | 'demanda';
export type RegraCfg = { ativa: boolean; valor: number };

export type Config = {
  modo: Modo;
  /** R$ por dia, somando todas as campanhas no ar que a IA criou. null = não definido (nada vai ao ar). */
  tetoDia: number | null;
  /** R$ por mês, o que já foi gasto pelas campanhas da IA. null = não definido (nada vai ao ar). */
  tetoMes: number | null;
  /** quanto a clínica aceita pagar por um agendamento (R$). Sem ele, as regras de verba não rodam. */
  metaAgendamento: number | null;
  /** quanto a IA pode mexer na verba de uma vez (%). */
  passoVerba: number;
  regras: Record<RegraId, RegraCfg>;
  /** CFM 2.336/2023, art. 5º: todo material precisa do registro da clínica e do diretor técnico. */
  identificacao: { clinica: string; registroCrm: string; diretor: string; crmDiretor: string; rqeDiretor: string };
  alteradoEm?: string;
  alteradoPor?: string;
};

export type Genero = 'todos' | 'feminino' | 'masculino';
export type Briefing = {
  servico: string;
  preco: number | null;
  unidades: string[];
  orcamentoDia: number;
  dias: number;
  idadeMin: number;
  idadeMax: number;
  genero: Genero;
  raioKm: number;
  diferenciais: string;
};

export type Variacao = {
  id: string;
  angulo: string;
  titulo: string;
  texto: string;
  descricao: string;
  /** o que a arte precisa mostrar (para o designer ou para um gerador de imagem) */
  arte: string;
  imagemHash?: string;
  metaCriativoId?: string;
  metaAnuncioId?: string;
};

export type StatusPlano = 'rascunho' | 'aprovado' | 'publicado' | 'ativo' | 'pausado' | 'arquivado';
export type Plano = {
  id: string;
  nome: string;
  status: StatusPlano;
  criadoEm: string;
  criadoPor: string;
  atualizadoEm: string;
  briefing: Briefing;
  estrategia: string;
  publico: string;
  variacoes: Variacao[];
  saudacao: string;
  mensagemWhats: string;
  palavras: string[];
  negativas: string[];
  /** quem escreveu: modelo de IA usado, ou 'modelo pronto' quando a IA não respondeu */
  autor: string;
  /** campanha do funil de aquisição (link rastreado e código na mensagem), criada quando o plano é aprovado */
  campanhaId?: string;
  codigo?: string;
  meta?: { campanhaId?: string; conjuntoId?: string };
  ativadoEm?: string;
  verbaMudouEm?: string;
  historico: { quando: string; quem: string; oque: string }[];
};

export type TipoDecisao = 'pausar' | 'reduzir' | 'aumentar' | 'criativo' | 'atendimento' | 'destaque' | 'criar' | 'alerta';
export type AcaoMeta = { tipo: 'pausar'; planoId: string } | { tipo: 'verba'; planoId: string; de: number; para: number };
export type StatusDecisao = 'pendente' | 'executada' | 'dispensada' | 'erro';
export type Decisao = {
  id: string;
  chave: string; // a mesma situação não vira duas decisões
  tipo: TipoDecisao;
  regra: RegraId | 'teto';
  alvo: string;
  titulo: string;
  motivo: string;
  fazer: string;
  acao?: AcaoMeta;
  /** sugestão de campanha nova: preenche o assistente de criação */
  sugestao?: { servico: string; preco: number | null };
  status: StatusDecisao;
  criadaEm: string;
  vistaEm: string;
  fechadaEm?: string;
  fechadaPor?: string;
  erro?: string;
};

/** Um anúncio (ou campanha da IA) com o que a Meta gastou e o que o Clinilink mostra que aconteceu. */
export type Linha = {
  nome: string;
  planoId?: string;
  pessoas: number;
  agendaram: number;
  pagaram: number;
  receita: number;
  gasto: number | null; // null = Meta não conectada
  impressoes: number;
  cliques: number;
  frequencia: number;
  verbaDia?: number;
  ativo?: boolean;
  diasNoAr?: number;
  diasDesdeVerba?: number;
};
