import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSqlite } from "../banco-sqlite.js";
import { simularIA } from "../pdf/ia-simulada.js";
import { anunciouSemMudar, perguntaDoQueFalta, respostaComPergunta } from "./faltando.js";
import { criarProvedorOpenRouter } from "./openrouter.js";
import { criarServicoDados } from "./servico.js";
import { validarConversa, validarDados, validarMinuta } from "./validar.js";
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

test("'serão incluídos no PDF' não é anúncio de reescrita", async () => {
  const ia = {
    nome: "openrouter",
    elaborarMinuta: async () => ({ titulo: "T", empresa: "E", clausulas: [{ titulo: "Foro", texto: "x" }], resposta: "ok" }),
    conversar: async () => ({ resposta: "Anotei os dados; eles serão incluídos no PDF.", alteracoes: [] }),
    extrairDados: async () => simularIA("x"),
  } as ProvedorIA;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(ia));
  const enviar = async (url: string, payload: object) => (await app.inject({ method: "POST", url, payload })).json();
  const c = await enviar("/elaboracoes", { mensagem: "Contrato" });
  const depois = await enviar(`/contratos/${c.codigo}/mensagens`, { mensagem: "dados" });
  assert.doesNotMatch(depois.mensagens.at(-1).texto, /nenhuma cláusula foi alterada/);
  banco.fechar();
});

test("minuta da IA sem foro ganha a cláusula; com foro, fica como veio", async () => {
  const titulos = async (texto: string) => {
    const ia = { nome: "openrouter", elaborarMinuta: async () => ({ titulo: "T", empresa: "E", clausulas: [{ titulo: "Objeto", texto }], resposta: "ok" }), extrairDados: async () => simularIA("x") } as unknown as ProvedorIA;
    const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
    const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(ia));
    const c = (await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Contrato" } })).json();
    banco.fechar();
    return c.clausulas.map((x: { titulo: string }) => x.titulo);
  };
  assert.deepEqual(await titulos("x"), ["Objeto", "Foro"]);
  assert.deepEqual(await titulos("Fica eleito o foro de Cidade Teste."), ["Objeto"]);
});

test("cláusula longa não derruba a minuta inteira; a minuta tem folga de tamanho e de tempo", async () => {
  assert.equal(validarMinuta({ titulo: "T", clausulas: [{ titulo: "O", texto: "x".repeat(2500) }] }).clausulas[0]!.texto.length, 2500);
  const corpos: { max_tokens: number }[] = [];
  const f = (async (_u: string, init: RequestInit) => { corpos.push(JSON.parse(String(init.body))); return new Response("{}", { status: 500 }); }) as unknown as typeof fetch;
  await assert.rejects(() => criarProvedorOpenRouter({ chave: "falsa", modelos: ["m:free"] }, f).elaborarMinuta!({ mensagem: "m" }));
  assert.equal(corpos[0]!.max_tokens, 16_000);
});

test("'ainda não alterei' e conversa sem pedido de mudança não geram o aviso", () => {
  assert.equal(anunciouSemMudar("Anotei os dados. Ainda não alterei as cláusulas.", "Reescreva nada: dados"), false);
  assert.equal(anunciouSemMudar("Reescrevi a cláusula 08.", "Dados das partes: CNPJ 1"), false);
  assert.equal(anunciouSemMudar("Reescrevi a cláusula 08.", "Reescreva a cláusula 08"), true);
});

test("texto um pouco maior numa tabela não descarta a leitura dos dados", () => {
  const longo = "x".repeat(200);
  const d = validarDados({ titulo: "T", contratada: {}, contratante: {}, modulos: [{ frente: longo }], cronograma: [{ entrega: longo, validacao: longo }], pagamentos: [{ descricao: longo, data: longo }] });
  assert.equal(d.cronograma[0]!.validacao.length, 200);
});
