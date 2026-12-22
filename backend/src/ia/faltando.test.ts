import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSqlite } from "../banco-sqlite.js";
import { simularIA } from "../pdf/ia-simulada.js";
import { perguntaDoQueFalta, respostaComPergunta } from "./faltando.js";
import { criarServicoDados } from "./servico.js";
import { validarConversa, validarMinuta } from "./validar.js";
import type { ProvedorIA } from "./tipos-ia.js";

// Sem rede. Dados fictícios.
test("pergunta só o que não foi informado; sem a lista da IA, não pergunta", () => {
  const p = perguntaDoQueFalta(["contratada_cnpj", "valor_total"]);
  assert.match(p, /CONTRATADA: razão social, endereço, e-mail e representante/);
  assert.match(p, /CONTRATANTE: razão social, CNPJ, endereço, e-mail e representante/);
  assert.doesNotMatch(p, /valor total/);
  assert.equal(perguntaDoQueFalta(undefined), "");
  assert.equal(validarConversa({ resposta: "ok" }).informados, undefined);
  assert.deepEqual(validarMinuta({ titulo: "T", clausulas: [{ titulo: "O", texto: "x" }], informados: ["foro", 3] }).informados, ["foro"]);
});

test("a minuta e a conversa terminam com a pergunta do que falta", async () => {
  const ia = {
    nome: "openrouter",
    elaborarMinuta: async () => ({ titulo: "T", empresa: "E", clausulas: [{ titulo: "Objeto", texto: "x" }], resposta: "Minuta pronta.", informados: ["contratada_razao"] }),
    conversar: async () => ({ resposta: "Anotado.", alteracoes: [], informados: ["contratada_razao", "contratada_cnpj"] }),
    extrairDados: async () => simularIA("x"),
  } as ProvedorIA;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(ia));
  const enviar = async (url: string, payload: object) => (await app.inject({ method: "POST", url, payload })).json();

  const c = await enviar("/elaboracoes", { mensagem: "Contrato" });
  assert.match(c.mensagens.at(-1).texto, /Minuta pronta\.[\s\S]*CONTRATADA: CNPJ/);
  const depois = await enviar(`/contratos/${c.codigo}/mensagens`, { mensagem: "CNPJ da contratada: 00.000.000/0001-00" });
  assert.match(depois.mensagens.at(-1).texto, /Anotado\.[\s\S]*CONTRATADA: endereço/);
  banco.fechar();
});

test("a lista feita pela própria IA sai da resposta quando o programa vai perguntar", () => {
  const r = respostaComPergunta("Anotei o CNPJ. Ainda faltam: CNPJ e endereço. O valor já consta.", ["contratada_cnpj"]);
  assert.match(r, /^Anotei o CNPJ\. O valor já consta\. Para o contrato sair completo/);
  assert.equal(respostaComPergunta("Ainda faltam dados.", undefined), "Ainda faltam dados.");
});

test("o que já deixou de ser perguntado não volta, mesmo que a IA esqueça de marcar", () => {
  const primeira = respostaComPergunta("Ok.", ["contratada_razao", "valor_total"]);
  const depois = respostaComPergunta("Anotado.", ["foro"], ["Montei a minuta.", primeira]);
  assert.doesNotMatch(depois, /CONTRATADA: razão social|valor total|foro/);
  assert.match(depois, /CONTRATADA: CNPJ/);
});

test("quando não falta nada, a lista errada da IA sai e o programa diz que está completo", () => {
  const todos = ["razao", "cnpj", "endereco", "email", "representante"].flatMap((k) => [`contratada_${k}`, `contratante_${k}`]).concat("valor_total", "forma_pagamento", "datas_entrega", "foro");
  assert.equal(respostaComPergunta("Anotado. Ainda faltam valor total e datas.", todos), "Anotado. Os dados essenciais já constam; pode aprovar as cláusulas e gerar o PDF.");
});

test("a IA diz que reescreveu mas nada mudou: o programa avisa", async () => {
  const ia = {
    nome: "openrouter",
    elaborarMinuta: async () => ({ titulo: "T", empresa: "E", clausulas: [{ titulo: "Foro", texto: "x" }], resposta: "ok" }),
    conversar: async () => ({ resposta: "Reescrevi a cláusula 01.", alteracoes: [] }),
    extrairDados: async () => simularIA("x"),
  } as ProvedorIA;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(ia));
  const enviar = async (url: string, payload: object) => (await app.inject({ method: "POST", url, payload })).json();
  const c = await enviar("/elaboracoes", { mensagem: "Contrato" });
  const depois = await enviar(`/contratos/${c.codigo}/mensagens`, { mensagem: "reescreva a 01" });
  assert.match(depois.mensagens.at(-1).texto, /nenhuma cláusula foi alterada/);
  banco.fechar();
});
