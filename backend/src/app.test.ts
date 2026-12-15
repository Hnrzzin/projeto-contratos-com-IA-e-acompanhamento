import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "./app.js";

const app = () => criarApp();

test("dados iniciais: quatro contratos fictícios", async () => {
  const r = await app().inject({ method: "GET", url: "/contratos" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().length, 4);
});

test("mensagem em Nova elaboração cria contrato em Contexto e minuta", async () => {
  const a = app();
  const r = await a.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Preciso de um contrato de fornecimento para a Horizonte" } });
  assert.equal(r.statusCode, 201);
  const c = r.json();
  assert.equal(c.codigo, "CTR-005");
  assert.equal(c.etapa, "contexto");
  assert.equal(c.elaboracao, "Em andamento");
  assert.equal(c.titulo, "Contrato de fornecimento");
  assert.equal(c.empresa, "Horizonte Operações Ltda.");
  assert.equal(c.mensagens.length, 2);
  const lista = await a.inject({ method: "GET", url: "/contratos" });
  assert.equal(lista.json().length, 5);
});

test("mensagem vazia é recusada", async () => {
  const r = await app().inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "   " } });
  assert.equal(r.statusCode, 422);
});

test("fluxo ponta a ponta até o fim, com estados da C-01", async () => {
  const a = app();
  const post = async (url: string) => a.inject({ method: "POST", url });
  const c = (await a.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Contrato de serviços" } })).json();
  const id = c.codigo;
  // revisão
  let r = await post(`/contratos/${id}/avancar-etapa`);
  assert.equal(r.json().etapa, "revisao");
  assert.equal(r.json().elaboracao, "Em revisão");
  // não avança com cláusulas pendentes
  r = await post(`/contratos/${id}/avancar-etapa`);
  assert.equal(r.statusCode, 409);
  for (const n of ["01", "02", "03"]) assert.equal((await post(`/contratos/${id}/clausulas/${n}/aprovar`)).statusCode, 200);
  // formalização
  r = await post(`/contratos/${id}/avancar-etapa`);
  assert.equal(r.json().etapa, "formalizacao");
  assert.equal(r.json().elaboracao, "Aprovada internamente");
  assert.equal(r.json().assinatura, "Aguardando envio");
  // não passa para gestão sem assinatura
  assert.equal((await post(`/contratos/${id}/avancar-etapa`)).statusCode, 409);
  const vistos: string[] = [];
  for (let i = 0; i < 3; i++) vistos.push((await post(`/contratos/${id}/avancar-situacao`)).json().assinatura);
  assert.deepEqual(vistos, ["Enviada", "Parcialmente assinada", "Assinada"]);
  // gestão
  r = await post(`/contratos/${id}/avancar-etapa`);
  assert.equal(r.json().etapa, "gestao");
  assert.equal(r.json().vigencia, "Vigente internamente");
  assert.equal(r.json().operacao, "Pendente");
  assert.equal((await post(`/contratos/${id}/avancar-situacao`)).json().operacao, "Em andamento");
  assert.equal((await post(`/contratos/${id}/avancar-situacao`)).json().operacao, "Concluída");
  assert.equal((await post(`/contratos/${id}/avancar-situacao`)).statusCode, 409);
  assert.equal((await post(`/contratos/${id}/avancar-etapa`)).statusCode, 409);
});

test("contrato arquivado não avança; código inexistente dá 404", async () => {
  const a = app();
  assert.equal((await a.inject({ method: "POST", url: "/contratos/CTR-003/avancar-etapa" })).statusCode, 409);
  assert.equal((await a.inject({ method: "GET", url: "/contratos/CTR-999" })).statusCode, 404);
});

test("conversa só aceita mensagem em Contexto e minuta", async () => {
  const a = app();
  const c = (await a.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "Acordo de confidencialidade" } })).json();
  let r = await a.inject({ method: "POST", url: `/contratos/${c.codigo}/mensagens`, payload: { mensagem: "A vigência é de 24 meses." } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().mensagens.length, 4);
  r = await a.inject({ method: "POST", url: "/contratos/CTR-001/mensagens", payload: { mensagem: "oi" } });
  assert.equal(r.statusCode, 409);
});

test("bancos independentes: reiniciar volta ao estado inicial", async () => {
  const a = app();
  await a.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "teste" } });
  const b = app();
  assert.equal((await b.inject({ method: "GET", url: "/contratos" })).json().length, 4);
});
