// Rotas do ADM para cadastrar funcionários, empresas contratantes e perfis da Novale. Só o administrador.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Papel } from "../auth/tipos-auth.js";
import { ErroDominio } from "../tipos.js";
import type { DependenciasCadastros, TipoEmpresa } from "./tipos-cadastros.js";

type Identificar = (req: FastifyRequest) => Promise<{ id: string; email: string; papel: Papel } | null>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function texto(v: unknown, campo: string, max: number, obrigatorio: boolean): string | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (obrigatorio) throw new ErroDominio(`Informe ${campo}.`, 422);
    return null;
  }
  if (typeof v !== "string" || v.trim().length > max) throw new ErroDominio(`${campo[0]!.toUpperCase()}${campo.slice(1)} inválido (até ${max} caracteres).`, 422);
  return v.trim().replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ");
}

/** Aceita CNPJ com ou sem pontuação; guarda no formato 00.000.000/0000-00. Não confere os dígitos verificadores (dados de teste podem ser fictícios). */
export function cnpjFormatado(v: unknown, obrigatorio: boolean): string | null {
  const bruto = texto(v, "o CNPJ", 30, obrigatorio);
  if (bruto === null) return null;
  const d = bruto.replace(/\D/g, "");
  if (d.length !== 14) throw new ErroDominio("O CNPJ precisa ter 14 números.", 422);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function registrarRotasCadastros(app: FastifyInstance, dep: DependenciasCadastros, identificar: Identificar) {
  const repo = dep.repositorio;
  async function exigirAdm(req: FastifyRequest) {
    const q = await identificar(req);
    if (!q) throw new ErroDominio("Sessão inválida ou expirada.", 401);
    if (q.papel !== "adm") throw new ErroDominio("Acesso restrito ao administrador.", 403);
  }
  app.addHook("onSend", async (req, resposta) => {
    if (req.url.startsWith("/adm/funcionarios") || req.url.startsWith("/adm/empresas") || req.url.startsWith("/adm/setores")) resposta.header("Cache-Control", "no-store");
  });

  app.get("/adm/setores", async (req) => {
    await exigirAdm(req);
    return repo.listarSetores();
  });

  app.get("/adm/funcionarios", async (req) => {
    await exigirAdm(req);
    return repo.listarFuncionarios();
  });

  app.post("/adm/funcionarios", async (req, resposta) => {
    await exigirAdm(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const nome = texto(b.nome, "o nome", 120, true)!;
    const email = texto(b.email, "o e-mail", 200, true)!.toLowerCase();
    if (!EMAIL.test(email)) throw new ErroDominio("E-mail inválido.", 422);
    const cargo = texto(b.cargo, "o cargo", 80, false);
    const setorId = b.setorId === undefined || b.setorId === null || b.setorId === "" ? null : String(b.setorId);
    if (setorId && !UUID.test(setorId)) throw new ErroDominio("Setor inválido.", 422);
    const r = await repo.criarFuncionario({ nome, email, cargo, setorId });
    if (r === "email_duplicado") throw new ErroDominio("Já existe um funcionário com este e-mail.", 409);
    if (r === "setor_invalido") throw new ErroDominio("Setor inválido.", 422);
    return resposta.status(201).send(r);
  });

  const tipoDaRota = (v: unknown): TipoEmpresa => {
    if (v === "contratante" || v === "novale") return v;
    throw new ErroDominio("Informe o tipo: contratante ou novale.", 422);
  };

  app.get<{ Querystring: { tipo?: string } }>("/adm/empresas", async (req) => {
    await exigirAdm(req);
    return repo.listarEmpresas(tipoDaRota(req.query?.tipo ?? "contratante"));
  });

  app.post("/adm/empresas", async (req, resposta) => {
    await exigirAdm(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const tipo = tipoDaRota(b.tipo ?? "contratante");
    const nome = texto(b.nome, "o nome da empresa", 200, true)!;
    // Perfil da Novale: o CNPJ é obrigatório (identifica qual empresa do grupo assina); contratante pode ficar sem.
    const cnpj = cnpjFormatado(b.cnpj, tipo === "novale");
    const endereco = texto(b.endereco, "o endereço", 300, false);
    const representante = texto(b.representante, "o representante", 200, false);
    const r = await repo.criarEmpresa({ tipo, nome, cnpj, endereco, representante });
    if (r === "cnpj_duplicado") throw new ErroDominio("Já existe uma empresa com este CNPJ.", 409);
    return resposta.status(201).send(r);
  });
}
