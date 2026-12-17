// Acesso ao Postgres (PostgREST, chave de serviço só no backend). Sem pacote novo.
import type { EmpresaCadastro, FuncionarioCadastro, RepositorioCadastros, Setor, TipoEmpresa } from "./tipos-cadastros.js";

interface Config { url: string; chavePublica: string; chaveServico: string }

type LinhaFuncionario = { id: string; nome: string; email: string; cargo: string | null; ativo: boolean; criado_em: string; setor_id: string | null };
type LinhaEmpresa = { id: string; tipo: TipoEmpresa; nome: string; cnpj: string | null; endereco: string | null; representante: string | null; criado_em: string };

const paraFuncionario = (l: LinhaFuncionario, setores: Map<string, string>): FuncionarioCadastro => ({ id: l.id, nome: l.nome, email: l.email, cargo: l.cargo, setor: l.setor_id ? setores.get(l.setor_id) ?? null : null, ativo: l.ativo, criadoEm: l.criado_em });
const paraEmpresa = (l: LinhaEmpresa): EmpresaCadastro => ({ id: l.id, tipo: l.tipo, nome: l.nome, cnpj: l.cnpj, endereco: l.endereco, representante: l.representante, criadoEm: l.criado_em });
const COLUNAS_FUNC = "id,nome,email,cargo,ativo,criado_em,setor_id";
const COLUNAS_EMP = "id,tipo,nome,cnpj,endereco,representante,criado_em";

export function criarRepositorioCadastros(cfg: Config, f: typeof fetch = fetch): RepositorioCadastros {
  const cab = { apikey: cfg.chaveServico, Authorization: `Bearer ${cfg.chaveServico}`, "Content-Type": "application/json" };
  const rest = (caminho: string, init: RequestInit = {}) =>
    f(`${cfg.url}/rest/v1${caminho}`, { ...init, headers: { ...cab, ...(init.headers as object) }, signal: AbortSignal.timeout(10_000) });
  const ler = async <T>(caminho: string): Promise<T> => {
    const r = await rest(caminho);
    if (!r.ok) throw new Error(`Falha ao consultar o banco (HTTP ${r.status}).`);
    return (await r.json()) as T;
  };
  const q = encodeURIComponent;
  /** Nome dos setores por id (a tabela de funcionários não tem vínculo formal com setores, então a ligação é feita aqui). */
  const nomesDosSetores = async () => new Map((await ler<Setor[]>("/setores?select=id,nome")).map((s) => [s.id, s.nome]));

  return {
    async listarSetores() {
      return (await ler<Setor[]>("/setores?ativo=eq.true&select=id,nome&order=nome")).map((s) => ({ id: s.id, nome: s.nome }));
    },
    async listarFuncionarios() {
      const [linhas, setores] = await Promise.all([ler<LinhaFuncionario[]>(`/funcionarios?select=${COLUNAS_FUNC}&order=nome`), nomesDosSetores()]);
      return linhas.map((l) => paraFuncionario(l, setores));
    },
    async criarFuncionario(d) {
      if (d.setorId) {
        const s = await ler<unknown[]>(`/setores?id=eq.${q(d.setorId)}&ativo=eq.true&select=id`);
        if (s.length === 0) return "setor_invalido";
      }
      const r = await rest(`/funcionarios?select=${COLUNAS_FUNC}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ nome: d.nome, email: d.email, cargo: d.cargo, setor_id: d.setorId, ativo: true }),
      });
      if (r.status === 409) return "email_duplicado";
      if (!r.ok) throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
      return paraFuncionario(((await r.json()) as LinhaFuncionario[])[0]!, await nomesDosSetores());
    },
    async listarEmpresas(tipo) {
      return (await ler<LinhaEmpresa[]>(`/empresas?tipo=eq.${tipo}&ativo=eq.true&select=${COLUNAS_EMP}&order=nome`)).map(paraEmpresa);
    },
    async criarEmpresa(d) {
      if (d.cnpj) {
        const ja = await ler<unknown[]>(`/empresas?tipo=eq.${d.tipo}&cnpj=eq.${q(d.cnpj)}&ativo=eq.true&select=id`);
        if (ja.length > 0) return "cnpj_duplicado";
      }
      const r = await rest(`/empresas?select=${COLUNAS_EMP}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ tipo: d.tipo, nome: d.nome, cnpj: d.cnpj, endereco: d.endereco, representante: d.representante, ativo: true }),
      });
      if (!r.ok) throw new Error(`Falha ao gravar no banco (HTTP ${r.status}).`);
      return paraEmpresa(((await r.json()) as LinhaEmpresa[])[0]!);
    },
  };
}
