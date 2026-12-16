// T-029: acesso da empresa contratante por link privado (D-54, D-56, D-68). Sem segredos neste arquivo.

export interface LinkEmpresa {
  id: string;
  contratoId: string;
  empresaId: string;
  expiraEm: string; // ISO
  revogadoEm: string | null;
  desativadoEm: string | null;
}

export interface DocumentoVigente {
  nome: string;
  versao: number;
  caminhoStorage: string;
}

/** Acesso ao Postgres (chave de serviço, só no backend). Trocável por um falso nos testes. */
export interface RepositorioLinks {
  buscarPorHash(hash: string): Promise<LinkEmpresa | null>;
  contratoEmpresa(contratoId: string): Promise<{ empresaId: string } | null>;
  /** Revoga os links ainda ativos do contrato (um link ativo por contrato). */
  revogarAtivosDoContrato(contratoId: string): Promise<void>;
  criar(contratoId: string, empresaId: string, hash: string, expiraEm: string): Promise<LinkEmpresa>;
  revogar(linkId: string): Promise<boolean>;
  /** Marca como desativado de forma atômica; false se o link já foi usado, revogado ou expirou. */
  reivindicar(linkId: string): Promise<boolean>;
  liberar(linkId: string): Promise<void>;
  registrarEvento(linkId: string, evento: string, ip: string | null): Promise<void>;
  documentoVigente(contratoId: string): Promise<DocumentoVigente | null>;
  /** Cria a próxima versão do documento `assinado` do contrato e devolve o caminho de armazenamento a usar. */
  proximoCaminhoAssinado(contratoId: string): Promise<{ versao: number; caminho: string }>;
  registrarVersaoAssinada(contratoId: string, versao: number, caminho: string, hashSha256: string, nome: string): Promise<void>;
}

/** Bucket privado. */
export interface Armazenamento {
  linkTemporario(caminho: string, segundos: number): Promise<string>;
  enviar(caminho: string, conteudo: Buffer): Promise<void>;
  remover(caminho: string): Promise<void>;
}

export interface DependenciasEmpresa {
  repositorio: RepositorioLinks;
  armazenamento: Armazenamento;
  agora?: () => number;
}

/** Valores em validação (não aprovados). */
export const LIMITES_EMPRESA = {
  validadePadraoDias: 30,
  validadeMaximaDias: 30,
  linkTemporarioSegundos: 300,
  tamanhoMaximoBytes: 20 * 1024 * 1024,
} as const;
