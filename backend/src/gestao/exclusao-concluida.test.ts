// C1: a exclusão definitiva vai pela função do banco (uma transação: etapa, histórico e observações); o backend só traduz a resposta.
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarRepositorioGestao } from "./supabase-gestao.js";

function repo(resposta: unknown, status = 200) {
  const chamadas: Array<{ url: string; metodo: string; corpo: string }> = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: init.method ?? "GET", corpo: String(init.body ?? "") });
    return new Response(JSON.stringify(resposta), { status });
  }) as unknown as typeof fetch;
  return { r: criarRepositorioGestao({ url: "https://x.invalid", chavePublica: "p", chaveServico: "s" }, f), chamadas };
}
const ID = "11111111-1111-4111-8111-111111111111";

test("exclusão: uma única chamada à função do banco, sem DELETE solto em etapas/histórico/observações", async () => {
  const { r, chamadas } = repo("ok");
  assert.equal(await r.excluirConcluida(ID), "ok");
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0]!.url, /\/rest\/v1\/rpc\/excluir_etapa_concluida$/);
  assert.equal(chamadas[0]!.metodo, "POST");
  assert.deepEqual(JSON.parse(chamadas[0]!.corpo), { p_etapa: ID });
});

test("exclusão: traduz 'nao_concluida' e 'nao_encontrada' e não aceita resposta desconhecida nem erro do banco", async () => {
  assert.equal(await repo("nao_concluida").r.excluirConcluida(ID), "nao_concluida");
  assert.equal(await repo("nao_encontrada").r.excluirConcluida(ID), "nao_encontrada");
  await assert.rejects(repo("talvez").r.excluirConcluida(ID), /inesperada/);
  await assert.rejects(repo({ message: "x" }, 500).r.excluirConcluida(ID), /HTTP 500/);
});
