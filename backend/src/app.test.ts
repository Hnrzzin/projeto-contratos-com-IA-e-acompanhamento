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
  assert.equal(c.empresa, "Empresa a definir", "o modelo de minuta não inventa a contratante");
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

test("cláusula: rejeitar, alterar e aprovar; só Aprovada libera o avanço", async () => {
  const a = app();
  const post = (url: string, payload?: unknown) => a.inject({ method: "POST", url, payload: payload as object });
  const base = "/contratos/CTR-001/clausulas";
  const estado = async (n: string) => (await a.inject({ method: "GET", url: "/contratos/CTR-001" })).json().clausulas.find((x: { numero: string }) => x.numero === n);
  // rejeitar com motivo
  let r = await post(`${base}/02/rejeitar`, { motivo: "Prazo incorreto" });
  assert.equal(r.statusCode, 200);
  assert.equal((await estado("02")).estado, "Rejeitada");
  assert.equal((await estado("02")).motivo, "Prazo incorreto");
  // alterar guarda o original e vira Alterada
  const original = (await estado("02")).texto;
  r = await post(`${base}/02/alterar`, { texto: "Vigência de 24 meses." });
  assert.equal(r.statusCode, 200);
  assert.equal((await estado("02")).estado, "Alterada");
  assert.equal((await estado("02")).textoOriginal, original);
  assert.equal((await estado("02")).motivo, undefined);
  // texto igual / vazio recusados
  assert.equal((await post(`${base}/02/alterar`, { texto: "Vigência de 24 meses." })).statusCode, 422);
  assert.equal((await post(`${base}/02/alterar`, { texto: "  " })).statusCode, 422);
  // Alterada e Rejeitada não liberam o avanço
  await post(`${base}/03/rejeitar`);
  assert.equal((await post("/contratos/CTR-001/avancar-etapa")).statusCode, 409);
  assert.equal((await post(`${base}/99/rejeitar`)).statusCode, 404);
  // aprovar libera; aprovada não pode mais ser rejeitada/alterada
  assert.equal((await post(`${base}/02/aprovar`)).statusCode, 200);
  assert.equal((await post(`${base}/03/aprovar`)).statusCode, 200);
  assert.equal((await post(`${base}/02/rejeitar`)).statusCode, 409);
  assert.equal((await post(`${base}/01/alterar`, { texto: "x" })).statusCode, 409);
  assert.equal((await post("/contratos/CTR-001/avancar-etapa")).json().etapa, "formalizacao");
  // fora da revisão
  assert.equal((await post("/contratos/CTR-004/clausulas/01/rejeitar")).statusCode, 409);
});

test("com login ligado, contratos e elaboração só respondem ao ADM", async () => {
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" || t === "tok-func" ? { id: t, email: "x@teste.invalid" } : null; } };
  const cadastro = {
    async perfilPorId(id: string) { return { papel: id === "tok-adm" ? "adm" : "funcionario", ativo: true }; },
    async funcionarioPorEmail() { return { id: "f1", ativo: true, perfilId: "tok-func" }; },
  };
  const a = criarApp(undefined, false, { gateway, cadastro } as unknown as Parameters<typeof criarApp>[2]);
  const rotas = [
    ["GET", "/contratos"], ["GET", "/contratos/CTR-001"], ["POST", "/elaboracoes"], ["POST", "/elaboracoes/anexo"],
    ["POST", "/contratos/CTR-001/mensagens"], ["POST", "/contratos/CTR-001/arquivar"], ["POST", "/contratos/CTR-001/avancar-etapa"],
    ["POST", "/contratos/CTR-001/avancar-situacao"], ["POST", "/contratos/CTR-001/clausulas/01/aprovar"],
    ["POST", "/contratos/CTR-001/clausulas/01/rejeitar"], ["POST", "/contratos/CTR-001/clausulas/01/alterar"],
  ] as const;
  for (const [method, url] of rotas) {
    assert.equal((await a.inject({ method, url })).statusCode, 401, `sem token: ${method} ${url}`);
    assert.equal((await a.inject({ method, url, headers: { authorization: "Bearer tok-func" } })).statusCode, 403, `funcionário: ${method} ${url}`);
  }
  assert.equal((await a.inject({ method: "GET", url: "/contratos", headers: { authorization: "Bearer tok-adm" } })).statusCode, 200);
  assert.equal((await a.inject({ method: "GET", url: "/health" })).statusCode, 200);
});
