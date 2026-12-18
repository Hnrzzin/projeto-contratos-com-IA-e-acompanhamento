// INT-02: o código CTR-NNN é reaproveitável; o espelho é achado pelo identificador do contrato.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarRepositorioEnvio } from "./supabase-envio.js";

type Linha = { id: string; empresa_id: string; origem_codigo: string; titulo: string };
function banco(contratos: Linha[]) {
  const f = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const alvo = u.pathname.split("/").at(-1);
    if (init?.method === "POST") {
      const corpo = JSON.parse(String(init.body));
      if (alvo === "contratos") {
        if (contratos.some((c) => c.origem_codigo === corpo.origem_codigo || c.id === corpo.id)) return new Response(null, { status: 409 });
        contratos.push({ id: corpo.id ?? "gerado", ...corpo });
        return Response.json([{ id: corpo.id ?? "gerado" }], { status: 201 });
      }
      return Response.json([{ id: "emp-1" }], { status: 201 });
    }
    if (alvo === "empresas") return Response.json([]);
    const filtro = (n: "id" | "origem_codigo") => u.searchParams.get(n)?.replace(/^eq\./, "");
    return Response.json(contratos.filter((c) => (filtro("id") ? c.id === filtro("id") : c.origem_codigo === filtro("origem_codigo"))));
  }) as unknown as typeof fetch;
  return criarRepositorioEnvio({ url: "https://x.invalid", chaveServico: "k" }, f);
}
const ANTIGO: Linha = { id: "id-antigo", empresa_id: "e0", origem_codigo: "CTR-001", titulo: "Contrato antigo" };
const contrato = (extra: object) => ({ codigo: "CTR-001", titulo: "Contrato antigo", empresa: "E", ...extra });

test("contrato novo que reaproveita o código não herda o espelho de outro", async () => {
  const repo = banco([{ ...ANTIGO }]);
  const novo = contrato({ espelhoId: "id-novo" });
  assert.equal(await repo.espelhoDoContrato(novo), null);
  await assert.rejects(() => repo.garantirEspelho(novo), (e: { status?: number }) => e.status === 409);
});

test("contrato novo cria o espelho com o próprio identificador e o reencontra", async () => {
  const contratos: Linha[] = [];
  const repo = banco(contratos);
  const c = contrato({ codigo: "CTR-007", espelhoId: "id-7" });
  assert.equal((await repo.garantirEspelho(c)).contratoId, "id-7");
  assert.equal((await repo.espelhoDoContrato(c))?.contratoId, "id-7");
  assert.equal(contratos.length, 1);
});

test("contrato antigo, sem identificador, segue ligado pelo código só se o título confere", async () => {
  const repo = banco([{ ...ANTIGO }]);
  assert.equal((await repo.espelhoDoContrato(contrato({})))?.contratoId, "id-antigo");
  assert.equal(await repo.espelhoDoContrato(contrato({ titulo: "Outro contrato" })), null);
});
