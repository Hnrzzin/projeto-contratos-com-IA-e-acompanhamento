// Conferência estática dos scripts SQL (não substitui os testes de isolamento num banco real).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const REVERTER = new URL("../migracoes-postgres/reverter/", import.meta.url);
const ler = (a: string) => readFileSync(new URL(a, REVERTER), "utf-8").replace(/--.*$/gm, "").toLowerCase();

test("nenhuma reversão desliga a RLS", () => {
  for (const a of readdirSync(REVERTER)) assert.doesNotMatch(ler(a), /disable\s+row\s+level\s+security/, a);
});

test("reverter a migração 2 retira os privilégios de quem está logado", () => {
  const sql = ler("20261216000002_reverter.sql");
  assert.match(sql, /revoke all on all tables in schema public from anon, authenticated;/);
  assert.match(sql, /revoke all on all sequences in schema public from anon, authenticated;/);
});
