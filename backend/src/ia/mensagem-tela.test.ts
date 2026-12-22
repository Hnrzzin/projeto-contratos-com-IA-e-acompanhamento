import assert from "node:assert/strict";
import { test } from "node:test";
import { perguntaDoQueFalta } from "./faltando.js";

// A tela organiza o texto que o backend escreve; o teste prende os dois ao mesmo formato.
const { blocos } = await import(new URL("../../../frontend/src/util/mensagem.ts", import.meta.url).href);

test("mensagem da IA vira parágrafo, lista do que falta, aviso e nota do anexo", () => {
  const texto = "Montei a minuta." + perguntaDoQueFalta(["contratada_cnpj", "foro"]) + " Atenção: nenhuma cláusula foi alterada. Peça de novo. Usei o anexo \"a.pdf\" (10 caracteres).";
  const b = blocos(texto);
  assert.deepEqual(b.map((x: { tipo: string }) => x.tipo), ["p", "p", "lista", "p", "aviso", "nota"]);
  assert.equal(b[2].itens.length, 3);
  assert.equal(b[2].itens[0].rotulo, "CONTRATADA");
  assert.match(b[4].texto, /Peça de novo\.$/);
});

test("texto livre com linhas e marcadores mantém a lista e perde os asteriscos", () => {
  assert.deepEqual(blocos("**Pronto.**\n- um\n- dois"), [{ tipo: "p", texto: "Pronto." }, { tipo: "lista", itens: [{ texto: "um" }, { texto: "dois" }] }]);
});
