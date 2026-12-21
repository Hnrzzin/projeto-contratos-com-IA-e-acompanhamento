import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { EtapaConcluidaAdm, EtapaDoFuncionario, LinhaAcompanhamento, ModuloAceite, RepositorioGestao } from "./tipos-gestao.js";

const E1 = "11111111-1111-4111-8111-111111111111"; // do funcionário A
const E2 = "22222222-2222-4222-8222-222222222222"; // do funcionário B (colega)
const M1 = "33333333-3333-4333-8333-333333333333";
const AGORA = Date.parse("2026-12-21T12:00:00Z");
const DIA = 86_400_000;
const base = (id: string): EtapaDoFuncionario => ({ id, contrato: "CTR-001", modulo: "Módulo 1 · X", etapa: `Etapa ${id.slice(0, 1)}`, criterio: null, prazo: "2026-12-20", concluida: false });

function montar() {
  // atribuições: E1 → fA, E2 → fB
  const dono: Record<string, string> = { [E1]: "fA", [E2]: "fB" };
  const etapas = new Map([[E1, base(E1)], [E2, base(E2)]]);
  const concluidaEm = new Map<string, number>(); // quando cada etapa foi concluída
  const observacoes = new Map<string, string>(); // D-113: observação do funcionário, uma por etapa
  const modulos: ModuloAceite[] = [{ id: M1, contrato: "CTR-001", modulo: "Módulo 1 · X", aceito: false }];
  const repo: RepositorioGestao = {
    async etapasDoFuncionario(f, corte) {
      return [...etapas.values()].filter((e) => dono[e.id] === f && !(e.concluida && corte && concluidaEm.get(e.id)! < corte.getTime()));
    },
    async concluirEtapa(f, id, _token, observacao) {
      if (dono[id] !== f) return "nao_encontrada";
      const e = etapas.get(id)!;
      if (e.concluida) return "ja_concluida";
      e.concluida = true;
      if (observacao) observacoes.set(id, observacao);
      concluidaEm.set(id, AGORA);
      return "ok";
    },
    async acompanhamento() { return [...etapas.values()].map((e): LinhaAcompanhamento => ({ ...e, funcionario: dono[e.id] === "fA" ? "Funcionária A" : "Funcionário B" })); },
    async modulos() { return modulos; },
    async registrarAceite(id, _q, observacao) { const m = modulos.find((x) => x.id === id); if (m) { m.aceito = true; m.observacao = observacao ?? null; } return !!m; },
    async contratos() { return [{ id: "c1", codigo: "CTR-001", titulo: "Contrato ficticio", empresa: "Empresa ficticia" }]; },
    async concluidas(corte) {
      return [...etapas.values()].filter((e) => e.concluida).map((e): EtapaConcluidaAdm => ({
        id: e.id, contrato: e.contrato, modulo: e.modulo, etapa: e.etapa, prazo: e.prazo, responsavel: dono[e.id]!, concluidaEm: new Date(concluidaEm.get(e.id)!).toISOString(),
        concluidaPor: "funcionario", oculta: concluidaEm.get(e.id)! < corte.getTime(),
      }));
    },
    async excluirConcluida(id) {
      const e = etapas.get(id);
      if (!e) return "nao_encontrada";
      if (!e.concluida) return "nao_concluida";
      etapas.delete(id);
      return "ok";
    },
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
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, undefined, { repositorio: repo, agora: () => AGORA });
  const h = (t: string) => ({ authorization: `Bearer ${t}` });
  return { app, h, etapas, modulos, concluidaEm, observacoes };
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

// T-077 (D-112): concluída some do funcionário depois de 3 dias, sem sair do banco; ADM vê todas e exclui só concluída.
function comConcluidaAntiga() {
  const m = montar();
  m.etapas.get(E1)!.concluida = true;
  m.concluidaEm.set(E1, AGORA - 3 * DIA - 60_000); // 3 dias e 1 minuto
  return m;
}

test("T-077: concluída há mais de 3 dias some do funcionário, mas continua guardada e o ADM a vê como oculta", async () => {
  const { app, h, etapas } = comConcluidaAntiga();
  const f = await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-a") });
  assert.deepEqual((f.json() as Array<{ id: string }>).map((e) => e.id), []);
  assert.ok(etapas.has(E1), "a linha continua no banco");
  const a = await app.inject({ method: "GET", url: "/adm/etapas-concluidas", headers: h("tok-adm") });
  assert.equal(a.statusCode, 200);
  const l = (a.json() as { etapas: EtapaConcluidaAdm[] }).etapas;
  assert.deepEqual(l.map((e) => [e.id, e.oculta]), [[E1, true]]);
});

test("T-077: concluída há menos de 3 dias ainda aparece; no limite exato (3 dias) ainda aparece", async () => {
  const { app, h, concluidaEm, etapas } = montar();
  etapas.get(E1)!.concluida = true;
  concluidaEm.set(E1, AGORA - 3 * DIA); // exatamente 3 dias
  const l = (await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-a") })).json() as Array<{ id: string; concluida: boolean }>;
  assert.deepEqual(l.map((e) => [e.id, e.concluida]), [[E1, true]]);
  const a = (await app.inject({ method: "GET", url: "/adm/etapas-concluidas", headers: h("tok-adm") })).json() as { etapas: EtapaConcluidaAdm[] };
  assert.equal(a.etapas[0]!.oculta, false);
});

test("T-077: etapa aberta nunca some do funcionário, por mais antigo que seja o prazo", async () => {
  const { app, h } = montar();
  const l = (await app.inject({ method: "GET", url: "/funcionario/etapas", headers: h("tok-a") })).json() as Array<{ id: string }>;
  assert.deepEqual(l.map((e) => e.id), [E1]);
});

test("T-077: ADM exclui só concluída; etapa aberta é recusada no backend (409) e continua guardada", async () => {
  const { app, h, etapas } = comConcluidaAntiga();
  const aberta = await app.inject({ method: "DELETE", url: `/adm/etapas-concluidas/${E2}`, headers: h("tok-adm") });
  assert.equal(aberta.statusCode, 409);
  assert.ok(etapas.has(E2));
  assert.equal((await app.inject({ method: "DELETE", url: `/adm/etapas-concluidas/${E1}`, headers: h("tok-adm") })).statusCode, 204);
  assert.ok(!etapas.has(E1));
  assert.ok(etapas.has(E2), "nenhuma outra etapa é apagada");
  assert.equal((await app.inject({ method: "DELETE", url: `/adm/etapas-concluidas/${E1}`, headers: h("tok-adm") })).statusCode, 404);
  assert.equal((await app.inject({ method: "DELETE", url: "/adm/etapas-concluidas/nao-e-uuid", headers: h("tok-adm") })).statusCode, 404);
});

test("T-077: funcionário não exclui nem lista concluídas do painel do ADM; sem login 401", async () => {
  const { app, h, etapas } = comConcluidaAntiga();
  for (const [m, u] of [["GET", "/adm/etapas-concluidas"], ["DELETE", `/adm/etapas-concluidas/${E1}`]] as const) {
    assert.equal((await app.inject({ method: m, url: u })).statusCode, 401, u);
    assert.equal((await app.inject({ method: m, url: u, headers: h("tok-a") })).statusCode, 403, u);
  }
  assert.ok(etapas.has(E1));
});

// T-078 (D-113): observação opcional do funcionário ao concluir; uma só, sem edição, sem leitura por tela.
const concluir = (m: ReturnType<typeof montar>, id: string, tok: string, corpo?: unknown) =>
  m.app.inject({ method: "POST", url: `/funcionario/etapas/${id}/concluir`, headers: m.h(tok), ...(corpo === undefined ? {} : { payload: corpo as object }) });

test("T-078: concluir sem observação continua funcionando e não grava nada", async () => {
  const m = montar();
  assert.equal((await concluir(m, E1, "tok-a")).statusCode, 204);
  assert.equal(m.observacoes.size, 0);
  const m2 = montar();
  assert.equal((await concluir(m2, E1, "tok-a", { observacao: "   " })).statusCode, 204);
  assert.equal(m2.observacoes.size, 0, "só espaços não é observação");
});

test("T-078: com texto, grava uma única observação (aparada)", async () => {
  const m = montar();
  assert.equal((await concluir(m, E1, "tok-a", { observacao: "  Feito com a equipe.  " })).statusCode, 204);
  assert.deepEqual([...m.observacoes], [[E1, "Feito com a equipe."]]);
});

test("T-078: segunda chamada ao backend não altera nem acrescenta (409 e a primeira fica)", async () => {
  const m = montar();
  await concluir(m, E1, "tok-a", { observacao: "primeira" });
  const r = await concluir(m, E1, "tok-a", { observacao: "trocada" });
  assert.equal(r.statusCode, 409);
  assert.deepEqual([...m.observacoes], [[E1, "primeira"]]);
  // concluída sem observação e depois tentando acrescentar: também recusado
  const m2 = montar();
  await concluir(m2, E1, "tok-a");
  assert.equal((await concluir(m2, E1, "tok-a", { observacao: "tarde demais" })).statusCode, 409);
  assert.equal(m2.observacoes.size, 0);
});

test("T-078: observação inválida (longa demais ou não texto) é recusada com 422 e a etapa NÃO é concluída", async () => {
  const m = montar();
  assert.equal((await concluir(m, E1, "tok-a", { observacao: "x".repeat(1001) })).statusCode, 422);
  assert.equal((await concluir(m, E1, "tok-a", { observacao: 123 })).statusCode, 422);
  assert.equal((await concluir(m, E1, "tok-a", { observacao: { a: 1 } })).statusCode, 422);
  assert.equal(m.etapas.get(E1)!.concluida, false);
  assert.equal((await concluir(m, E1, "tok-a", { observacao: "x".repeat(1000) })).statusCode, 204, "1000 é aceito");
});

test("T-078: funcionário A não grava observação em etapa do B (404) e a etapa do B segue aberta", async () => {
  const m = montar();
  assert.equal((await concluir(m, E2, "tok-a", { observacao: "invasão" })).statusCode, 404);
  assert.equal(m.etapas.get(E2)!.concluida, false);
  assert.equal(m.observacoes.size, 0);
});

test("T-078: nenhuma rota do funcionário devolve observação, e ele não alcança as rotas do ADM", async () => {
  const m = montar();
  await concluir(m, E1, "tok-a", { observacao: "texto sigiloso do funcionario" });
  const l = await m.app.inject({ method: "GET", url: "/funcionario/etapas", headers: m.h("tok-a") });
  assert.ok(!JSON.stringify(l.json()).includes("sigiloso"));
  assert.ok(!Object.keys((l.json() as Array<object>)[0]!).some((k) => /observ/i.test(k)));
  for (const u of ["/adm/acompanhamento", "/adm/etapas-concluidas"]) {
    assert.equal((await m.app.inject({ method: "GET", url: u, headers: m.h("tok-a") })).statusCode, 403, u);
  }
  // S-02 não aprovada: nem as rotas do ADM expõem a observação.
  const adm = await m.app.inject({ method: "GET", url: "/adm/etapas-concluidas", headers: m.h("tok-adm") });
  assert.ok(!JSON.stringify(adm.json()).includes("sigiloso"));
});

test("aceite do módulo: observação opcional (1000 no máximo, só espaços = nenhuma, tipo errado 422) e só o ADM grava", async () => {
  const { app, h } = montar();
  const url = `/adm/modulos/${M1}/aceite`;
  const post = (payload: unknown, tok = "tok-adm") => app.inject({ method: "POST", url, headers: h(tok), payload: payload as object });
  assert.equal((await post({ observacao: "x".repeat(1001) })).statusCode, 422);
  assert.equal((await post({ observacao: 5 })).statusCode, 422);
  assert.equal((await post({ observacao: "texto" }, "tok-a")).statusCode, 403);
  assert.equal((await post({ observacao: "   " })).statusCode, 204);
  assert.equal(((await app.inject({ method: "GET", url: "/adm/acompanhamento", headers: h("tok-adm") })).json() as { modulos: ModuloAceite[] }).modulos[0]!.observacao, null);
});

test("aceite do módulo: a observação escrita (aparada) fica registrada e aparece para o ADM", async () => {
  const { app, h } = montar();
  assert.equal((await app.inject({ method: "POST", url: `/adm/modulos/${M1}/aceite`, headers: h("tok-adm"), payload: { observacao: "  aceito por e-mail em 21/12  " } })).statusCode, 204);
  const m = ((await app.inject({ method: "GET", url: "/adm/acompanhamento", headers: h("tok-adm") })).json() as { modulos: ModuloAceite[] }).modulos[0]!;
  assert.equal(m.observacao, "aceito por e-mail em 21/12");
});

test("Melhoria 3: exclusão em lote apaga só as concluídas, conta as ignoradas, valida a lista e exige ADM", async () => {
  const { app, h, etapas } = comConcluidaAntiga();
  const url = "/adm/etapas-concluidas/excluir";
  const post = (payload: unknown, headers?: { authorization: string }) => app.inject({ method: "POST", url, headers, payload: payload as object });
  assert.equal((await post({ ids: [E1] })).statusCode, 401);
  assert.equal((await post({ ids: [E1] }, h("tok-a"))).statusCode, 403);
  for (const ruim of [{}, { ids: [] }, { ids: ["nao-e-uuid"] }, { ids: [5] }, { ids: Array(201).fill(E1) }]) assert.equal((await post(ruim, h("tok-adm"))).statusCode, 422);
  assert.ok(etapas.has(E1));
  const r = await post({ ids: [E1, E1, E2, "33333333-3333-4333-8333-333333333333"] }, h("tok-adm"));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json(), { excluidas: 1, ignoradas: 2 }); // E1 (uma vez), E2 aberta e inexistente ignoradas
  assert.ok(!etapas.has(E1));
  assert.ok(etapas.has(E2), "etapa aberta continua guardada");
});
