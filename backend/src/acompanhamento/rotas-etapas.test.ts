import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { RepositorioEnvio } from "../envio/tipos-envio.js";
import type { Armazenamento, RepositorioLinks } from "../empresa/tipos-empresa.js";
import { criarRepositorioGestao } from "../gestao/supabase-gestao.js";
import { criarRepositorioAcomp } from "./supabase-acomp.js";
import type { RepositorioAcomp, ResultadoEtapa } from "./tipos-acomp.js";

const E = "33333333-3333-4333-8333-333333333333";
const F = "22222222-2222-4222-8222-222222222222";
const ADM = { authorization: "Bearer tok-adm" };

function montar(resultado: ResultadoEtapa = "ok") {
  const chamadas: unknown[][] = [];
  const registrar = (nome: string) => async (...args: unknown[]) => { chamadas.push([nome, ...args]); return resultado; };
  const repo = {
    criarEtapa: registrar("criar"), editarEtapa: registrar("editar"), arquivarEtapa: registrar("arquivar"), observar: registrar("observar"), atribuir: registrar("atribuir"),
    async registro() { return { historico: [], observacoes: [] }; },
  } as unknown as RepositorioAcomp;
  const envio = { async espelhoDoContrato({ codigo: c }: { codigo: string }) { return c === "CTR-002" ? { contratoId: "c1", empresaId: "e1" } : null; } } as unknown as RepositorioEnvio;
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = { async perfilPorId(id: string) { return { papel: id === "u-adm" ? "adm" : "funcionario", ativo: true }; }, async funcionarioPorEmail() { return { id: F, ativo: true, perfilId: "u-f" }; } } as unknown as CadastroAcesso;
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, { repositorio: {} as RepositorioLinks, armazenamento: {} as Armazenamento }, undefined, { repositorio: envio }, { repositorio: repo });
  return { app, chamadas };
}

const ROTAS = [
  ["POST", "/adm/contratos/CTR-002/etapas", { nome: "Entrega", prazo: "2027-01-10", tipo: "interna" }],
  ["PUT", `/adm/etapas/${E}`, { nome: "Outro nome" }],
  ["POST", `/adm/etapas/${E}/arquivar`, {}],
  ["POST", `/adm/etapas/${E}/recuperar`, {}],
  ["GET", `/adm/etapas/${E}/registro`, undefined],
  ["POST", `/adm/etapas/${E}/observacoes`, { texto: "Atrasou por motivo X" }],
] as const;

test("rotas de etapa: anônimo 401 e funcionário 403, sem tocar no banco", async () => {
  const { app, chamadas } = montar();
  for (const [method, url, payload] of ROTAS) {
    assert.equal((await app.inject({ method, url, payload })).statusCode, 401, url);
    assert.equal((await app.inject({ method, url, payload, headers: { authorization: "Bearer tok-func" } })).statusCode, 403, url);
  }
  assert.deepEqual(chamadas, []);
});

test("adicionar, editar, arquivar, recuperar e observar levam o autor da sessão", async () => {
  const { app, chamadas } = montar();
  for (const [method, url, payload] of ROTAS) assert.ok((await app.inject({ method, url, payload, headers: ADM })).statusCode < 300, url);
  const autor = { id: "u-adm", nome: "adm@teste.invalid" };
  assert.deepEqual(chamadas, [
    ["criar", "c1", { nome: "Entrega", prazo: "2027-01-10", tipo: "interna", moduloId: null, funcionarioId: null }, null, autor],
    ["editar", E, { nome: "Outro nome" }, null, autor],
    ["arquivar", E, true, null, autor],
    ["arquivar", E, false, null, autor],
    ["observar", E, "Atrasou por motivo X", autor],
  ]);
});

test("validação: nome, data, tipo, responsável, motivo, observação e edição vazia dão 422", async () => {
  const { app, chamadas } = montar();
  const ruins: [string, string, object][] = [
    ["POST", "/adm/contratos/CTR-002/etapas", { nome: " ", prazo: "2027-01-10", tipo: "interna" }],
    ["POST", "/adm/contratos/CTR-002/etapas", { nome: "x", prazo: "2027-02-30", tipo: "interna" }],
    ["POST", "/adm/contratos/CTR-002/etapas", { nome: "x", prazo: "2027-01-10", tipo: "outra" }],
    ["POST", "/adm/contratos/CTR-002/etapas", { nome: "x", prazo: "2027-01-10", tipo: "interna", funcionarioId: 3 }],
    ["POST", "/adm/contratos/CTR-002/etapas", { nome: "x", prazo: "2027-01-10", tipo: "interna", moduloId: "abc" }],
    ["PUT", `/adm/etapas/${E}`, {}],
    ["PUT", `/adm/etapas/${E}`, { prazo: "10/01/2027" }],
    ["PUT", `/adm/etapas/${E}`, { nome: "x", motivo: "m".repeat(301) }],
    ["POST", `/adm/etapas/${E}/observacoes`, { texto: "  " }],
    ["POST", `/adm/etapas/${E}/observacoes`, { texto: "o".repeat(1001) }],
  ];
  for (const [method, url, payload] of ruins) assert.equal((await app.inject({ method: method as "POST", url, payload, headers: ADM })).statusCode, 422, JSON.stringify(payload));
  assert.deepEqual(chamadas, []);
});

test("recusas do banco viram mensagem em português com o status certo", async () => {
  const casos: [ResultadoEtapa, number, RegExp][] = [["concluida", 409, /concluída/], ["duplicada", 409, /já/i], ["etapa_inexistente", 404, /não encontrada/], ["recorrente", 409, /recorrente/]];
  for (const [codigo, status, texto] of casos) {
    const r = await montar(codigo).app.inject({ method: "PUT", url: `/adm/etapas/${E}`, payload: { nome: "x" }, headers: ADM });
    assert.equal(r.statusCode, status, codigo);
    assert.match(r.json().erro, texto);
  }
  const r = await montar("concluida").app.inject({ method: "PUT", url: `/adm/etapas/${E}/responsavel`, payload: { funcionarioId: F }, headers: ADM });
  assert.equal(r.statusCode, 409, "responsável de etapa concluída");
});

test("banco: arquivadas ficam fora de listas, avisos, acompanhamento e conclusão", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(decodeURIComponent(u)); return new Response("[]"); }) as typeof fetch;
  const cfg = { url: "http://x.invalid", chavePublica: "p", chaveServico: "s" };
  const acomp = criarRepositorioAcomp(cfg, f);
  const gestao = criarRepositorioGestao(cfg, f);
  await acomp.listar("c1");
  await acomp.abertas();
  await acomp.concluirPeloAdm(E, new Date());
  await acomp.registrarCobranca(E, new Date());
  await gestao.etapasDoFuncionario("f1");
  await gestao.acompanhamento();
  await gestao.concluirEtapa("f1", E, "tok");
  assert.equal(urls.length, 8);
  for (const u of urls) assert.match(u, /arquivada_em=is\.null/, u);
});

test("banco: cada alteração chama uma função (transação única) e traduz a recusa", async () => {
  const pedidos: { url: string; corpo: Record<string, unknown> }[] = [];
  let resposta = () => new Response(null, { status: 204 });
  const f = (async (u: string, i: RequestInit) => { pedidos.push({ url: u, corpo: JSON.parse(String(i.body)) }); return resposta(); }) as unknown as typeof fetch;
  const acomp = criarRepositorioAcomp({ url: "http://x.invalid", chaveServico: "s" }, f);
  const autor = { id: "u1", nome: "adm" };
  assert.equal(await acomp.editarEtapa(E, { nome: "n", funcionarioId: null }, "m", autor), "ok");
  assert.match(pedidos[0]!.url, /\/rpc\/editar_etapa$/);
  assert.deepEqual(pedidos[0]!.corpo, { p_etapa: E, p_nome: "n", p_prazo: null, p_tipo: null, p_mudar_responsavel: true, p_funcionario: null, p_motivo: "m", p_autor: "u1", p_autor_nome: "adm" });
  resposta = () => new Response(JSON.stringify({ code: "P0001", message: "duplicada" }), { status: 400 });
  assert.equal(await acomp.observar(E, "t", autor), "duplicada");
  resposta = () => new Response(JSON.stringify({ code: "23514", message: "qualquer" }), { status: 400 });
  await assert.rejects(acomp.arquivarEtapa(E, true, null, autor), /HTTP 400/);
  assert.equal(await acomp.arquivarEtapa("nao-e-uuid", true, null, autor), "etapa_inexistente");
});
