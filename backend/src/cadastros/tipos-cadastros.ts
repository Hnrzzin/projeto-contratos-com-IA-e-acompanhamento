// Cadastros feitos pelo ADM: funcionários, empresas contratantes e perfis da Novale (outros CNPJs do grupo).
export type TipoEmpresa = "contratante" | "novale";

export interface Setor { id: string; nome: string }
export interface FuncionarioCadastro { id: string; nome: string; email: string; cargo: string | null; setor: string | null; ativo: boolean; criadoEm: string }
export interface EmpresaCadastro { id: string; tipo: TipoEmpresa; nome: string; cnpj: string | null; endereco: string | null; representante: string | null; criadoEm: string }

export interface NovoFuncionario { nome: string; email: string; cargo: string | null; setorId: string | null }
export interface NovaEmpresa { tipo: TipoEmpresa; nome: string; cnpj: string | null; endereco: string | null; representante: string | null }

export interface RepositorioCadastros {
  listarSetores(): Promise<Setor[]>;
  listarFuncionarios(): Promise<FuncionarioCadastro[]>;
  criarFuncionario(d: NovoFuncionario): Promise<FuncionarioCadastro | "email_duplicado" | "setor_invalido">;
  listarEmpresas(tipo: TipoEmpresa): Promise<EmpresaCadastro[]>;
  criarEmpresa(d: NovaEmpresa): Promise<EmpresaCadastro | "cnpj_duplicado">;
}

export interface DependenciasCadastros { repositorio: RepositorioCadastros }
