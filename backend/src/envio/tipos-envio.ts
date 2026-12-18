// Envio e assinatura nos detalhes do contrato (plano aprovado em 16/12/2026). Sem segredos neste arquivo.

export type EstadoLink = "ativo" | "vencido" | "revogado" | "usado";

export interface Espelho {
  contratoId: string;
  empresaId: string;
}

export interface DadosEnvio {
  pdf: { nome: string; versao: number; em: string } | null;
  link: { id: string; expiraEm: string; revogadoEm: string | null; desativadoEm: string | null } | null;
  assinado: { nome: string; versao: number; em: string; hash: string | null } | null;
}

/** Perfil da Novale (um dos CNPJs do grupo) escolhido para assinar o contrato. */
export interface PerfilNovale { id: string; nome: string; cnpj: string | null; endereco: string | null; representante: string | null }

/** Acesso ao Postgres para o espelho do contrato e seus documentos (chave de serviço, só no backend). */
export interface RepositorioEnvio {
  /** Procura o contrato espelhado pelo código da elaboração; não cria. */
  espelhoDoCodigo(codigo: string): Promise<Espelho | null>;
  /** Cria (uma única vez) o contrato e a empresa no Supabase; idempotente. */
  garantirEspelho(codigo: string, titulo: string, empresaNome: string): Promise<Espelho>;
  /** Marca o contrato espelhado como importado e grava os dados básicos digitados (sem valores). */
  marcarImportado(contratoId: string, d: { codigoReferencia: string | null; assinadoEm: string; vigenciaInicio: string; vigenciaFim: string }): Promise<void>;
  dados(contratoId: string): Promise<DadosEnvio>;
  /** Contrato arquivado: o espelho fica inativo, e suas etapas saem das listas e avisos (nada é apagado). */
  arquivarEspelho(contratoId: string): Promise<void>;
  perfilNovale(contratoId: string): Promise<PerfilNovale | null>;
  /** Grava o perfil do contrato (null tira). Só aceita empresa do tipo "novale". */
  definirPerfilNovale(contratoId: string, perfilId: string | null): Promise<"ok" | "perfil_invalido">;
  proximoCaminhoPdf(contratoId: string): Promise<{ versao: number; caminho: string }>;
  registrarVersaoPdf(contratoId: string, versao: number, caminho: string, hashSha256: string, nome: string): Promise<void>;
  caminhoAssinado(contratoId: string): Promise<{ caminho: string; nome: string } | null>;
}
