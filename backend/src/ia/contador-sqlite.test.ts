import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { criarContadorSqlite } from "./contador-sqlite.js";
import { criarProvedorOpenRouter } from "./openrouter.js";

test("contador de pedidos: sobrevive ao reinício, respeita o limite e zera na troca de dia", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "uso-"));
  const arquivo = join(pasta, "c.db");
  let agora = Date.parse("2026-12-18T10:00:00Z");
  let pedidos = 0;
  const f = (async () => { pedidos++; return new Response("{}", { status: 500 }); }) as unknown as typeof fetch;
  const abertos: Array<{ fechar(): void }> = [];
  const novo = () => {
    const contador = criarContadorSqlite(arquivo);
    abertos.push(contador);
    return criarProvedorOpenRouter({ chave: "teste", modelos: ["a:free"], limiteDiario: 2, agora: () => agora, contador }, f);
  };
  try {
    const antes = novo();
    await assert.rejects(() => antes.extrairImportacao!("x"));
    const depois = novo(); // "reinício"
    assert.deepEqual(depois.usoDoDia!(), { usados: 1, limite: 2 });
    await assert.rejects(() => depois.extrairImportacao!("x"));
    await assert.rejects(() => novo().extrairImportacao!("x"));
    assert.equal(pedidos, 2, "o 3º não saiu");
    agora = Date.parse("2026-12-19T00:30:00Z");
    assert.deepEqual(novo().usoDoDia!(), { usados: 0, limite: 2 });
  } finally {
    for (const c of abertos) c.fechar();
    rmSync(pasta, { recursive: true, force: true });
  }
});
