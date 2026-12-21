// Envio e assinatura nos detalhes do contrato (plano aprovado em 16/12/2026). Sem segredos neste arquivo.

export type EstadoLink = "ativo" | "vencido" | "revogado" | "usado";

export type ContratoDoEspelho = { codigo: string; titulo: string; espelhoId?: string };

export interface Espelho {
  contratoId: string;
  empresaId: string;
}

export interface DadosEnvio {
  pdf: { nome: string; versao: number; em: string } | null;
  link: { id: string; expiraEm: string; revogadoEm: string | null; desativadoEm: string | null } | null;
  /** `recebidoEm` e `ip`: o registro do recebimento pelo link da empresa (null se o arquivo entrou por outro caminho, como a importação). */
  assinado: { nome: string; versao: number; em: string; hash: string | null; recebidoEm?: string | null; ip?: string | null } | null;
}

/** Perfil da Novale (um dos CNPJs do grupo) escolhido para assinar o contrato. */
export interface PerfilNovale { id: string; nome: string; cnpj: string | null; endereco: string | null; representante: string | null }

/** Acesso ao Postgres para o espelho do contrato e seus documentos (chave de serviço, só no backend). */
export interface RepositorioEnvio {
  /** Procura o contrato espelhado (pelo identificador; nos antigos, pelo código e título); não cria. */
  espelhoDoContrato(c: ContratoDoEspelho): Promise<Espelho | null>;
  /** Cria (uma única vez) o contrato e a empresa no Supabase; idempotente. 409 se o código for de outro contrato. */
  garantirEspelho(c: ContratoDoEspelho & { empresa: string }): Promise<Espelho>;
  /** Marca o contrato espelhado como importado e grava os dados básicos digitados (sem valores). */
  marcarImportado(contratoId: string, d: { codigoReferencia: string | null; assinadoEm: string; vigenciaInicio: string; vigenciaFim: string | null }): Promise<void>;
  dados(contratoId: string): Promise<DadosEnvio>;
  /** Contratos ativos que já têm arquivo assinado recebido: id do espelho e código da elaboração. */
  recebidos(): Promise<{ id: string; codigo: string }[]>;
  /** A empresa contratante ligada ao contrato, com os dados do cadastro. */
  contratante(contratoId: string): Promise<PerfilNovale | null>;
  /** Liga o contrato a uma empresa contratante cadastrada; null volta à empresa com o nome `nomePadrao`. */
  definirContratante(contratoId: string, empresaId: string | null, nomePadrao: string): Promise<"ok" | "empresa_invalida">;
  /** Contrato arquivado: o espelho fica inativo, e suas etapas saem das listas e avisos (nada é apagado). */
  arquivarEspelho(contratoId: string, autor?: string): Promise<void>;
  perfilNovale(contratoId: string): Promise<PerfilNovale | null>;
  /** Grava o perfil do contrato (null tira). Só aceita empresa do tipo "novale". */
  definirPerfilNovale(contratoId: string, perfilId: string | null): Promise<"ok" | "perfil_invalido">;
  /** Existe e é do tipo "novale"? Para conferir antes de criar qualquer coisa. */
  ehPerfilNovale(perfilId: string): Promise<boolean>;
  registrarVersaoPdf(contratoId: string, caminho: string, hashSha256: string, nome: string): Promise<number>;
  caminhoAssinado(contratoId: string): Promise<{ caminho: string; nome: string } | null>;
}
