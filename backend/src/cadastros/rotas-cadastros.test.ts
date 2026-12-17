import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { EmpresaCadastro, FuncionarioCadastro, RepositorioCadastros } from "./tipos-cadastros.js";
import { cnpjFormatado } from "./rotas-cadastros.js";

// Sem rede nem banco: repositório falso em memória. Dados fictícios.
function montar() {
  const funcs: FuncionarioCadastro[] = [];
  const emps: EmpresaCadastro[] = [];
  const repo: RepositorioCadastros = {
    async listarSetores() { return [{ id: "11111111-1111-4111-8111-111111111111", nome: "Financeiro" }]; },
    async listarFuncionarios() { return funcs; },
    async criarFuncionario(d) {
      if (funcs.some((f) => f.email === d.email)) return "email_duplicado";
      const f = { id: `f${funcs.length + 1}`, nome: d.nome, email: d.email, cargo: d.cargo, setor: d.setorId ? "Financeiro" : null, ativo: true, criadoEm: "2026-12-17" };
      funcs.push(f);
      return f;
    },
    async listarEmpresas(tipo) { return emps.filter((e) => e.tipo === tipo); },
    async criarEmpresa(d) {
      if (d.cnpj && emps.some((e) => e.tipo === d.tipo && e.cnpj === d.cnpj)) return "cnpj_duplicado";
      const e = { id: `e${emps.length + 1}`, ...d, criadoEm: "2026-12-17" };
      emps.push(e);
      return e;
    },
  };
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; },
    async funcionarioPorEmail() { return { id: "f1", ativo: true, perfilId: "u-f" }; },
  } as unknown as CadastroAcesso;
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, undefined, undefined, undefined, undefined, undefined, { repositorio: repo });
  return app;
}
const adm = { authorization: "Bearer tok-adm" };

test("cadastros: sem login 401 e funcionário 403", async () => {
  const app = montar();
  assert.equal((await app.inject({ method: "GET", url: "/adm/funcionarios" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/adm/empresas", payload: { nome: "X" }, headers: { authorization: "Bearer tok-func" } })).statusCode, 403);
});

test("cadastros: ADM adiciona funcionário; e-mail repetido, e-mail inválido e nome vazio são recusados", async () => {
  const app = montar();
  const ok = await app.inject({ method: "POST", url: "/adm/funcionarios", headers: adm, payload: { nome: "Ana Teste", email: "ANA@teste.invalid", cargo: "Analista", setorId: "11111111-1111-4111-8111-111111111111" } });
  assert.equal(ok.statusCode, 201);
  assert.equal(ok.json().email, "ana@teste.invalid");
  assert.equal((await app.inject({ method: "POST", url: "/adm/funcionarios", headers: adm, payload: { nome: "Outra", email: "ana@teste.invalid" } })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/adm/funcionarios", headers: adm, payload: { nome: "Sem arroba", email: "sem-arroba" } })).statusCode, 422);
  assert.equal((await app.inject({ method: "POST", url: "/adm/funcionarios", headers: adm, payload: { nome: " ", email: "b@teste.invalid" } })).statusCode, 422);
  assert.equal((await app.inject({ method: "GET", url: "/adm/funcionarios", headers: adm })).json().length, 1);
});

test("cadastros: empresa contratante com CNPJ opcional; perfil da Novale exige CNPJ e guarda endereço e representante", async () => {
  const app = montar();
  const c = await app.inject({ method: "POST", url: "/adm/empresas", headers: adm, payload: { nome: "Empresa Alfa Ltda.", cnpj: "12345678000190" } });
  assert.equal(c.statusCode, 201);
  assert.equal(c.json().cnpj, "12.345.678/0001-90");
  assert.equal((await app.inject({ method: "POST", url: "/adm/empresas", headers: adm, payload: { nome: "Empresa Alfa 2" } })).statusCode, 201);
  assert.equal((await app.inject({ method: "POST", url: "/adm/empresas", headers: adm, payload: { nome: "Repetida", cnpj: "12.345.678/0001-90" } })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/adm/empresas", headers: adm, payload: { tipo: "novale", nome: "Novale Filial" } })).statusCode, 422);
  const n = await app.inject({ method: "POST", url: "/adm/empresas", headers: adm, payload: { tipo: "novale", nome: "Novale Filial", cnpj: "98765432000110", endereco: "Rua Fictícia, 1", representante: "Fulana de Tal" } });
  assert.equal(n.statusCode, 201);
  assert.equal(n.json().representante, "Fulana de Tal");
  assert.equal((await app.inject({ method: "GET", url: "/adm/empresas?tipo=novale", headers: adm })).json().length, 1);
  assert.equal((await app.inject({ method: "GET", url: "/adm/empresas?tipo=contratante", headers: adm })).json().length, 2);
  assert.equal((await app.inject({ method: "GET", url: "/adm/empresas?tipo=outra", headers: adm })).statusCode, 422);
});

test("CNPJ: aceita com ou sem pontuação, recusa tamanho errado", () => {
  assert.equal(cnpjFormatado("12.345.678/0001-90", true), "12.345.678/0001-90");
  assert.equal(cnpjFormatado("", false), null);
  assert.throws(() => cnpjFormatado("123", true), /14 números/);
});

test("arquivar: muda para Arquivada, não apaga, e arquivar de novo é recusado", async () => {
  const app = criarApp(criarBancoSimulado());
  const antes = (await app.inject({ method: "GET", url: "/contratos" })).json().length;
  const r = await app.inject({ method: "POST", url: "/contratos/CTR-001/arquivar" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().elaboracao, "Arquivada");
  assert.equal((await app.inject({ method: "GET", url: "/contratos" })).json().length, antes);
  assert.equal((await app.inject({ method: "POST", url: "/contratos/CTR-001/arquivar" })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/contratos/CTR-999/arquivar" })).statusCode, 404);
});
