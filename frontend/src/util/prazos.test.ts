// @ts-nocheck: teste do Node (sem tipos no frontend). Rodar na pasta frontend: node --test src/util/prazos.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { rotuloAtraso, DIAS_MUITO_ATRASADA } from "./prazos.ts";

test("rótulo do atraso: até 6 dias \"Atrasada\", a partir de 7 \"Muito atrasada\" (D-140)", () => {
  assert.equal(DIAS_MUITO_ATRASADA, 7);
  assert.equal(rotuloAtraso(1), "Atrasada · 1 dia");
  assert.equal(rotuloAtraso(6), "Atrasada · 6 dias");
  assert.equal(rotuloAtraso(7), "Muito atrasada · 7 dias");
  assert.equal(rotuloAtraso(30), "Muito atrasada · 30 dias");
});
