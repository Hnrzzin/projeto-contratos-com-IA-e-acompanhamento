import assert from "node:assert/strict";
import { test } from "node:test";
import { lerTudo } from "./ler-tudo.js";

test("lista maior que uma página do PostgREST vem inteira", async () => {
  const linhas = Array.from({ length: 2300 }, (_, i) => i);
  const pedidos: string[] = [];
  const r = await lerTudo(async (c) => {
    pedidos.push(c);
    const u = new URL(c, "http://x.invalid");
    const inicio = Number(u.searchParams.get("offset"));
    return linhas.slice(inicio, inicio + Number(u.searchParams.get("limit")));
  }, "/etapas?order=prazo");
  assert.equal(r.length, 2300);
  assert.equal(pedidos.length, 3);
});
