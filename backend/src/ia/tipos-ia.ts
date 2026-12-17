// IA do sistema (plano aprovado em 16/12/2026): um adaptador por provedor, o mesmo formato de saída para todos.
// A IA só PROPÕE dados; o backend valida o formato e o ADM revisa (prévia e resumo). Sem segredos neste arquivo.
import type { DadosContrato } from "../pdf/modelo-contrato.js";

export interface EntradaExtracao {
  /** Pedido do ADM na conversa (texto). */
  pedido: string;
  titulo: string;
  empresa: string;
  /** Cláusulas do contrato no sistema (título e texto); o PDF usa as do sistema, a IA só as lê como contexto. */
  clausulas: { titulo: string; texto: string }[];
  /** Documentos de apoio (PDF em base64), quando houver. */
  documentos?: { nome: string; pdfBase64: string }[];
}

export interface ResultadoIA<T> {
  dados: T;
  fonte: "simulada" | "anthropic" | "openrouter";
}

/** Dados básicos propostos pela IA para um contrato já assinado. Tudo opcional: o que não estiver no PDF fica de fora. Sem valores nem dados bancários. */
export interface DadosImportacao {
  titulo?: string;
  empresa?: string;
  codigoReferencia?: string;
  assinadoEm?: string; // AAAA-MM-DD
  vigenciaInicio?: string;
  vigenciaFim?: string;
  etapas?: { nome: string; dia: number; tipo: "interna" | "externa" }[];
  /** Etapas com data certa (entregas, validações, pagamentos, marcos), agrupadas por módulo/frente quando houver. */
  etapasPontuais?: { nome: string; data: string; tipo: "interna" | "externa"; modulo?: string }[];
}

/** Primeira minuta proposta pela IA na elaboração: só PROPÕE; vira cláusulas "Pendente" para revisão humana. */
export interface MinutaIA {
  titulo: string;
  empresa: string;
  clausulas: { titulo: string; texto: string }[];
  /** Resposta curta ao usuário (até 600 caracteres). */
  resposta: string;
}

/** Mensagem da conversa de elaboração (depois da primeira minuta). A IA responde e PROPÕE novo texto para cláusulas; a rota só aplica nas ainda não aprovadas. */
export interface EntradaConversa {
  mensagem: string;
  anexo?: string;
  titulo: string;
  empresa: string;
  clausulas: { numero: string; titulo: string; texto: string; estado: string }[];
  historico: { papel: "usuario" | "assistente"; texto: string }[];
}
export interface RespostaConversa {
  resposta: string;
  alteracoes: { numero: string; texto: string }[];
}

export interface ProvedorIA {
  readonly nome: "simulada" | "anthropic" | "openrouter";
  extrairDados(e: EntradaExtracao): Promise<DadosContrato>;
  /** Opcional: sugere os dados básicos de um contrato já assinado a partir do TEXTO do documento (lido localmente; o arquivo não vai ao provedor). */
  extrairImportacao?(texto: string): Promise<DadosImportacao>;
  /** Opcional: monta a primeira minuta (título, empresa, cláusulas) a partir da mensagem e do texto do anexo (lido localmente). Só dados fictícios/anonimizados. */
  elaborarMinuta?(entrada: { mensagem: string; anexo?: string }): Promise<MinutaIA>;
  /** Opcional: responde uma mensagem da conversa e propõe edições nas cláusulas. Só dados fictícios/anonimizados. */
  conversar?(entrada: EntradaConversa): Promise<RespostaConversa>;
}

/** `limite`: o limite diário gratuito acabou (todos os modelos recusaram por limite ou o contador local chegou ao teto). */
export class ErroIA extends Error {
  constructor(mensagem: string, public limite = false) {
    super(mensagem);
  }
}

export interface EventoUso {
  funcao: string;
  provedor: string;
  modelo?: string;
  ms: number;
  tokensEntrada?: number;
  tokensSaida?: number;
  ok: boolean;
}
