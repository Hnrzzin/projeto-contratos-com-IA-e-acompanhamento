// T-028: contratos entre as regras de login e o Supabase. Sem segredos neste arquivo.

export type Papel = "adm" | "funcionario";

export interface Sessao {
  accessToken: string;
  expiraEmSegundos: number;
  usuarioId: string;
  email: string;
}

/** Fala com o Supabase Auth (API REST). Trocável por um falso nos testes. */
export interface GatewayAuth {
  loginSenha(email: string, senha: string): Promise<Sessao | null>;
  /** Pede o envio do código de 6 dígitos ao e-mail. Só deve ser chamado para e-mail já cadastrado e ativo. */
  enviarCodigo(email: string): Promise<void>;
  /** Troca o código por sessão. null quando o código é inválido, expirado ou já usado. */
  verificarCodigo(email: string, codigo: string): Promise<Sessao | null>;
  usuarioDoToken(accessToken: string): Promise<{ id: string; email: string } | null>;
  sair(accessToken: string): Promise<void>;
}

export interface FuncionarioCadastrado {
  id: string;
  ativo: boolean;
  perfilId: string | null;
}

export interface PerfilCadastrado {
  papel: Papel;
  ativo: boolean;
}

/** Consulta o cadastro no Postgres (chave de serviço, só no backend). */
export interface CadastroAcesso {
  funcionarioPorEmail(email: string): Promise<FuncionarioCadastrado | null>;
  perfilPorId(id: string): Promise<PerfilCadastrado | null>;
  /** Cria o perfil `funcionario` no primeiro acesso e liga ao cadastro feito pelo ADM. */
  ligarPerfilFuncionario(usuarioId: string, email: string, funcionarioId: string): Promise<void>;
}

export interface DependenciasAuth {
  gateway: GatewayAuth;
  cadastro: CadastroAcesso;
  agora?: () => number;
}
