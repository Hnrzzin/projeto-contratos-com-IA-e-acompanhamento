// Etapa 3 da auditoria: origem do pedido, estado esperado, assinatura sem documento e envio de anexo à IA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "./app.js";
import { criarBancoSimulado } from "./banco-simulado.js";
import { arquivarRegra, registrarAssinaturasRegra } from "./regras.js";
import { criarServicoDados } from "./ia/servico.js";
import type { ProvedorIA } from "./ia/tipos-ia.js";
import type { DependenciasEnvio } from "./envio/rotas-envio.js";

test("pedido que altera dados vindo de outro site é recusado; local e sem Origin passam", async () => {
  const app = criarApp(criarBancoSimulado());
  const post = (origin?: string) => app.inject({ method: "POST", url: "/contratos/CTR-001/arquivar", headers: origin ? { origin } : {} });
  assert.equal((await post("https://malicioso.example")).statusCode, 403);
  assert.equal((await post("http://localhost.malicioso.example")).statusCode, 403);
  assert.equal((await post("http://localhost:5173")).statusCode, 200);
  assert.equal((await app.inject({ url: "/contratos", headers: { origin: "https://malicioso.example" } })).statusCode, 200, "leitura: o navegador já barra pelo CORS");
});

test("o segundo clique, com o estado antigo, recebe 409 e não avança de novo", async () => {
  const banco = criarBancoSimulado();
  const app = criarApp(banco);
  const clicar = () => app.inject({ method: "POST", url: "/contratos/CTR-004/avancar-situacao", payload: { de: "Pendente" } });
  const [a, b] = await Promise.all([clicar(), clicar()]);
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
  assert.equal((await banco.buscarContrato("CTR-004"))!.operacao, "Em andamento");
});

test("com envio de documentos ligado, 'Assinada' não se marca à mão; arquivado não registra assinatura", async () => {
  const banco = criarBancoSimulado();
  const c = await banco.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "formalizacao", elaboracao: "Aprovada internamente", assinatura: "Parcialmente assinada", clausulas: [], mensagens: [] });
  const app = criarApp(banco, false, undefined, undefined, undefined, {} as DependenciasEnvio);
  assert.equal((await app.inject({ method: "POST", url: `/contratos/${c.codigo}/avancar-situacao` })).statusCode, 409);
  arquivarRegra(c);
  assert.throws(() => registrarAssinaturasRegra(c), /arquivado/);
});

test("texto do anexo só vai à IA com o envio habilitado e confirmado", async () => {
  const enviados: (string | undefined)[] = [];
  const provedor = { nome: "openrouter", async extrairDados() { throw new Error("x"); }, async elaborarMinuta(e: { anexo?: string }) { enviados.push(e.anexo); return { titulo: "T", empresa: "E", resposta: "ok", clausulas: [] }; } } as unknown as ProvedorIA;
  const anexo = { arquivo: "a.pdf", tamanho: "1 KB", texto: "SEGREDO FICTÍCIO" };
  for (const [enviarDocumentos, confirmaEnvioIA] of [[false, true], [true, false], [true, true]] as const) {
    const app = criarApp(criarBancoSimulado(), false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(provedor, { enviarDocumentos }));
    const r = await app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "contrato", anexo, confirmaEnvioIA } });
    assert.equal(r.statusCode, 201, r.body);
    const resposta = r.json().mensagens[1].texto as string;
    assert.equal(resposta.includes("não foi enviado"), !(enviarDocumentos && confirmaEnvioIA), resposta);
  }
  assert.deepEqual(enviados, [undefined, undefined, "SEGREDO FICTÍCIO"]);
});

test("o mesmo pedido de elaboração enviado duas vezes ao mesmo tempo cria um contrato só", async () => {
  const banco = criarBancoSimulado();
  const antes = (await banco.listarContratos()).length;
  // a repetição só se sobrepõe quando a resposta demora, como com a IA real
  const lenta = { nome: "openrouter", async extrairDados() { throw new Error("x"); }, async elaborarMinuta() { await new Promise((ok) => setTimeout(ok, 50)); return { titulo: "T", empresa: "E", resposta: "ok", clausulas: [] }; } } as unknown as ProvedorIA;
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(lenta));
  const enviar = () => app.inject({ method: "POST", url: "/elaboracoes", payload: { mensagem: "contrato de serviços" } });
  const r = await Promise.all([enviar(), enviar()]);
  assert.deepEqual(r.map((x) => x.statusCode).sort(), [201, 409]);
  assert.equal((await banco.listarContratos()).length, antes + 1);
});

test("contrato arquivado enquanto a IA responde: a mensagem não é gravada", async () => {
  const banco = criarBancoSimulado();
  const c = await banco.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", clausulas: [], mensagens: [] });
  const provedor = { nome: "openrouter", async extrairDados() { throw new Error("x"); }, async conversar() { await banco.arquivar(c.codigo); return { resposta: "ok", alteracoes: [] }; } } as unknown as ProvedorIA;
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(provedor));
  assert.equal((await app.inject({ method: "POST", url: `/contratos/${c.codigo}/mensagens`, payload: { mensagem: "oi" } })).statusCode, 409);
  assert.equal((await banco.buscarContrato(c.codigo))!.mensagens.length, 0);
});

test("toda resposta leva cabeçalhos de segurança; rotas de sessão e de dados não ficam em cache; /health e erros também", async () => {
  const app = criarApp(criarBancoSimulado());
  for (const [url, cache] of [["/contratos", true], ["/health", false], ["/rota-que-nao-existe", false]] as const) {
    const r = await app.inject({ method: "GET", url });
    assert.equal(r.headers["x-content-type-options"], "nosniff", url);
    assert.equal(r.headers["x-frame-options"], "DENY", url);
    assert.equal(r.headers["referrer-policy"], "no-referrer", url);
    assert.equal(r.headers["cache-control"] === "no-store", cache, url);
  }
});

test("erro inesperado: o usuário recebe um código curto, o mesmo do cabeçalho; sem detalhe interno; códigos diferem entre pedidos", async () => {
  const banco = criarBancoSimulado();
  banco.listarContratos = async () => { throw new Error("SEGREDO-INTERNO falha no banco"); };
  const app = criarApp(banco);
  const a = await app.inject({ method: "GET", url: "/contratos" });
  const b = await app.inject({ method: "GET", url: "/contratos" });
  assert.equal(a.statusCode, 500);
  const codigo = a.headers["x-request-id"] as string;
  assert.match(codigo, /^[0-9a-f]{8}$/);
  assert.equal(a.json().erro, `Erro interno. Se continuar, informe o código ${codigo}.`);
  assert.ok(!a.body.includes("SEGREDO"));
  assert.notEqual(codigo, b.headers["x-request-id"]);
});
