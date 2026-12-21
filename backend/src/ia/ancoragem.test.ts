import assert from "node:assert/strict";
import { test } from "node:test";
import { avisoDeAncoragem, dataNoTexto, naoEncontradosNoTexto } from "./ancoragem.js";

const TEXTO = "CONTRATO Nº CTR-2026/045 entre a ALFA Serviços Ltda. e a BETA Tecnologia S.A. Assinado em 5 de março de 2027. Vigência de 01/04/2027 a 31.03.2028. Entrega do Módulo 1 em 2027-06-15.";

test("ancoragem: datas em várias formas são achadas; data que não está no texto não", () => {
  const t = TEXTO.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const d of ["2027-03-05", "2027-04-01", "2028-03-31", "2027-06-15"]) assert.equal(dataNoTexto(t, d), true, d);
  for (const d of ["2027-03-06", "2027-05-01", "2026-03-05"]) assert.equal(dataNoTexto(t, d), false, d);
});

test("ancoragem: tudo presente = sem aviso; dado inventado ou calculado vira aviso com rótulo, sem texto do contrato", () => {
  const ok = { empresa: "Beta Tecnologia S.A.", codigoReferencia: "CTR-2026/045", assinadoEm: "2027-03-05", vigenciaInicio: "2027-04-01", vigenciaFim: "2028-03-31", etapasPontuais: [{ nome: "Entrega", data: "2027-06-15", tipo: "externa" as const }] };
  assert.deepEqual(avisoDeAncoragem(TEXTO, ok), []);
  const f = naoEncontradosNoTexto(TEXTO, { ...ok, empresa: "Gama Outra Empresa", assinadoEm: "2027-03-09", vigenciaFim: "2028-04-30", etapasPontuais: [{ nome: "X", data: "2030-01-01", tipo: "interna" }, { nome: "Y", data: "2031-01-01", tipo: "interna" }] });
  assert.deepEqual(f, ["o nome da empresa", "a data de assinatura", "o fim da vigência", "as datas de 2 etapas"]);
  const aviso = avisoDeAncoragem(TEXTO, { assinadoEm: "2027-03-09" });
  assert.equal(aviso.length, 1);
  assert.match(aviso[0]!, /Não achei no texto lido: a data de assinatura/);
  assert.ok(!aviso[0]!.includes("ALFA"));
});

test("ancoragem: nome escrito de outra forma (sigla, pontuação, acento) ainda é achado; nome sem relação não", () => {
  assert.deepEqual(naoEncontradosNoTexto("Contratante: Beta Tecnologia e Serviços Sociedade Anônima", { empresa: "BETA TECNOLOGIA E SERVICOS S.A." }), []);
  assert.deepEqual(naoEncontradosNoTexto("Contratante: Beta Tecnologia", { empresa: "Zeta Mineração Brasil" }), ["o nome da empresa"]);
});
