import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { EtapaDoFuncionario, LinhaAcompanhamento, ModuloAceite, RepositorioGestao } from "./tipos-gestao.js";

const E1 = "11111111-1111-4111-8111-111111111111"; // do funcionário A
const E2 = "22222222-2222-4222-8222-222222222222"; // do funcionário B (colega)
const M1 = "33333333-3333-4333-8333-333333333333";
const base = (id: string): EtapaDoFuncionario => ({ id, contrato: "CTR-001", modulo: "Módulo 1 · X", etapa: `Etapa ${id.slice(0, 1)}`, criterio: null, prazo: "2026-12-20", concluida: false });

function montar() {
  // atribuições: E1 → fA, E2 → fB
  const dono: Record<string, string> = { [E1]: "fA", [E2]: "fB" };
  const etapas = new Map([[E1, base(E1)], [E2, base(E2)]]);
  const modulos: ModuloAceite[] = [{ id: M1, contrato: "CTR-001", modulo: "Módulo 1 · X", aceito: false }];
  const repo: RepositorioGestao = {
    async etapasDoFuncionario(f) { return [...etapas.values()].filter((e) => dono[e.id] === f); },
    async concluirEtapa(f, id) {
      if (dono[id] !== f) return "nao_encontrada";
      const e = etapas.get(id)!;
      if (e.concluida) return "ja_concluida";
      e.concluida = true;
      return "ok";
    },
    async acompanhamento() { return [...etapas.values()].map((e): LinhaAcompanhamento => ({ ...e, funcionario: dono[e.id] === "fA" ? "Funcionária A" : "Funcionário B" })); },
    async modulos() { return modulos; },
    async registrarAceite(id) { const m = modulos.find((x) => x.id === id); if (m) m.aceito = true; return !!m; },
    async contratos() { return [{ id: "c1", codigo: "CTR-001", titulo: "Contrato ficticio", empresa: "Empresa ficticia" }]; },
  };
  const gateway = {
    async usuarioDoToken(t: string) {
      return ({ "tok-adm": { id: "u-adm", email: "adm@teste.invalid" }, "tok-a": { id: "u-a", email: "a@teste.invalid" }, "tok-b": { id: "u-b", email: "b@teste.invalid" } } as Record<string, { id: string; email: string }>)[t] ?? null;
    },
  } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; },
    async funcionarioPorEmail(email: string) {
      return email.startsWith("a@") ? { id: "fA", ativo: true, perfilId: "u-a" } : email.startsWith("b@") ? { id: "fB", ativo: true, perfilId: "u-b" } : null;
    },
  } as unknown as CadastroAcesso;
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, undefined, { repositorio: repo });
  const h = (t: string) => ({ authorization: `Bearer ${t}` });
  return { app, h, etapas, modulos };
}

test("funcionário vê só as próprias etapas, sem valores nem campos extras", async () => {
  const { app, h } = montar();
  const r = await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-a") });
  assert.equal(r.statusCode, 200);
  const l = r.json() as Array<Record<string, unknown>>;
  assert.deepEqual(l.map((e) => e.id), [E1]);
  assert.deepEqual(Object.keys(l[0]!).sort(), ["concluida", "contrato", "criterio", "etapa", "id", "modulo", "prazo"]);
  assert.ok(!/valor|R\$|Funcion/i.test(JSON.stringify(l)));
  assert.equal(r.headers["cache-control"], "no-store");
});

test("sem login 401; ADM nas rotas do funcionário 403; funcionário nas rotas do ADM 403", async () => {
  const { app, h } = montar();
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/etapas" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-xx") })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-adm") })).statusCode, 403);
  for (const [m, u] of [["GET", "/adm/acompanhamento"], ["GET", "/adm/contratos"], ["POST", `/adm/modulos/${M1}/aceite`]] as const) {
    assert.equal((await app.inject({ method: m, url: u })).statusCode, 401, u);
    assert.equal((await app.inject({ method: m, url: u, headers: h("tok-a") })).statusCode, 403, u);
  }
});

test("funcionário conclui a própria etapa; repetir dá 409", async () => {
  const { app, h, etapas } = montar();
  assert.equal((await app.inject({ method: "POST", url: `/funcionario/etapas/${E1}/concluir`, headers: h("tok-a") })).statusCode, 204);
  assert.equal(etapas.get(E1)!.concluida, true);
  assert.equal((await app.inject({ method: "POST", url: `/funcionario/etapas/${E1}/concluir`, headers: h("tok-a") })).statusCode, 409);
});

test("alterar a requisição não dá acesso a etapa de colega: 404 e nada muda", async () => {
  const { app, h, etapas } = montar();
  const r = await app.inject({ method: "POST", url: `/funcionario/etapas/${E2}/concluir`, headers: h("tok-a"), payload: { funcionarioId: "fB" } });
  assert.equal(r.statusCode, 404);
  assert.equal(etapas.get(E2)!.concluida, false);
  const lista = await app.inject({ method: "GET", url: "/funcionario/etapas?funcionarioId=fB", headers: h("tok-a") });
  assert.deepEqual((lista.json() as EtapaDoFuncionario[]).map((e) => e.id), [E1]);
  assert.equal((await app.inject({ method: "POST", url: "/funcionario/etapas/nao-uuid/concluir", headers: h("tok-a") })).statusCode, 404);
});

test("ADM vê acompanhamento e módulos, lista contratos e registra o aceite", async () => {
  const { app, h, modulos } = montar();
  const r = await app.inject({ method: "GET", url: "/adm/acompanhamento", headers: h("tok-adm") });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().etapas.length, 2);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos", headers: h("tok-adm") })).json()[0].codigo, "CTR-001");
  assert.equal((await app.inject({ method: "POST", url: `/adm/modulos/${M1}/aceite`, headers: h("tok-adm") })).statusCode, 204);
  assert.equal(modulos[0]!.aceito, true);
  assert.equal((await app.inject({ method: "POST", url: "/adm/modulos/44444444-4444-4444-8444-444444444444/aceite", headers: h("tok-adm") })).statusCode, 404);
});

test("erro interno do repositório não vaza detalhes", async () => {
  const { app, h } = montar();
  const { app: app2 } = (() => {
    const gateway = { async usuarioDoToken() { return { id: "u-adm", email: "adm@teste.invalid" }; } } as unknown as GatewayAuth;
    const cadastro = { async perfilPorId() { return { papel: "adm", ativo: true }; } } as unknown as CadastroAcesso;
    const repo = { async acompanhamento() { throw new Error("segredo-interno https://x.invalid"); }, async modulos() { return []; } } as unknown as RepositorioGestao;
    return { app: criarApp(criarBancoSimulado(), false, { gateway, cadastro }, undefined, { repositorio: repo }) };
  })();
  void app; void h;
  const r = await app2.inject({ method: "GET", url: "/adm/acompanhamento", headers: { authorization: "Bearer x" } });
  assert.equal(r.statusCode, 500);
  assert.ok(!r.body.includes("segredo-interno"));
});
