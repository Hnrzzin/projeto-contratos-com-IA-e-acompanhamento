import assert from "node:assert/strict";
import { test } from "node:test";
import { dataValida } from "./acompanhamento/series.js";
import { diaDeNegocio } from "./data-negocio.js";

test("às 22h de 18/12 em Brasília ainda é 18/12", () => {
  assert.equal(diaDeNegocio(Date.parse("2026-12-19T01:00:00Z")), "2026-12-18");
  assert.equal(diaDeNegocio(Date.parse("2026-12-19T03:00:00Z")), "2026-12-19");
});

test("fim da vigência que não existe no calendário é recusado", () => {
  assert.equal(dataValida("2027-02-30"), false);
  assert.equal(dataValida("2027-02-28"), true);
});
