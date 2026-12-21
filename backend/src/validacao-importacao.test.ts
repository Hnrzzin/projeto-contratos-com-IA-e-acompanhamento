// Validação de 18/12: a importação de ponta a ponta, em processo, com o OpenRouter SIMULADO (nenhuma chamada de rede)
// e os repositórios reais de envio e do banco local. Dados 100% fictícios.
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "./app.js";
import { criarBancoSqlite } from "./banco-sqlite.js";
import { prazosDaEtapa } from "./acompanhamento/sugestao.js";
import type { ModuloNovo, RepositorioAcomp } from "./acompanhamento/tipos-acomp.js";
import type { CadastroAcesso, GatewayAuth } from "./auth/tipos-auth.js";
import type { Armazenamento, RepositorioLinks } from "./empresa/tipos-empresa.js";
import { criarRepositorioEnvio } from "./envio/supabase-envio.js";
import { criarProvedorOpenRouter } from "./ia/openrouter.js";
import { criarServicoDados } from "./ia/servico.js";
import type { EventoUso } from "./ia/tipos-ia.js";
import { gerarPdf } from "./pdf/escrever-pdf.js";

const PERFIL = "33333333-3333-4333-8333-333333333333";
const CONTRATANTE = "Empresa Beta Indústria Ltda.";
const HOJE = Date.parse("2026-12-18T15:00:00Z");
const PDF = gerarPdf([{ t: "paragrafo", texto: "Contrato fictício de teste com vigência, partes e cronograma identificados." }], { titulo: "T", cabecalhoEsquerda: "N", cabecalhoDireita: "D", subcabecalho: "C" });
const SEM = "A IA não encontrou etapas com data neste contrato. Confira o cronograma do documento ou adicione à mão.";
const resposta = (dados: unknown) => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "x", arguments: JSON.stringify(dados) } }] } }] }), { status: 200 });

function montar(respostasIa: unknown[] = []) {
  let chamadasIa = 0;
  const eventos: EventoUso[] = [];
  const ia = criarProvedorOpenRouter({ chave: "chave-falsa", modelos: ["um:free", "dois:free"], registrar: (e) => eventos.push(e) },
    (async () => { chamadasIa++; const r = respostasIa.shift(); if (!r) throw new Error("sem resposta simulada"); return resposta(r); }) as unknown as typeof fetch);

  // PostgREST de mentira por baixo do repositório REAL de envio.
  let perfilGravado: string | null = null;
  let espelho: { id: string; empresa_id: string } | null = null;
  const envio = criarRepositorioEnvio({ url: "http://postgrest.invalid", chaveServico: "falsa" }, (async (u: string, init: RequestInit = {}) => {
    const url = new URL(u), metodo = init.method ?? "GET", corpo = init.body ? JSON.parse(String(init.body)) : {};
    const ok = (linhas: unknown[], status = 200) => new Response(status === 204 ? null : JSON.stringify(linhas), { status });
    if (url.pathname.endsWith("/empresas")) {
      if (metodo === "POST") return ok([{ id: "e1" }], 201);
      return ok(url.searchParams.get("tipo") === "eq.novale" && url.searchParams.get("id") === `eq.${PERFIL}` ? [{ id: PERFIL }] : []);
    }
    if (metodo === "POST") { espelho = { id: "c1", empresa_id: "e1" }; return ok([espelho], 201); }
    if (metodo === "PATCH") { if ("empresa_novale_id" in corpo) perfilGravado = corpo.empresa_novale_id; return ok([], 204); }
    if (url.searchParams.get("select")?.startsWith("perfil:")) return ok([{ perfil: perfilGravado ? { id: PERFIL, nome: "Novale Filial Teste Ltda." } : null }]);
    return ok(espelho ? [espelho] : []);
  }) as unknown as typeof fetch);

  let estrutura: ModuloNovo[] = [];
  const acomp = { async temModulos() { return false; }, async criarEstrutura(_c: string, m: ModuloNovo[]) { estrutura = m; }, async confirmarAssinaturas() {} } as unknown as RepositorioAcomp;
  const gateway = { async usuarioDoToken() { return { id: "u-adm", email: "adm@teste.invalid" }; } } as unknown as GatewayAuth;
  const cadastro = { async perfilPorId() { return { papel: "adm", ativo: true }; } } as unknown as CadastroAcesso;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(banco, false, { gateway, cadastro }, { repositorio: {} as RepositorioLinks, armazenamento: {} as Armazenamento }, undefined, { repositorio: envio }, { repositorio: acomp, agora: () => HOJE }, criarServicoDados(ia, { enviarDocumentos: true }));
  const headers = { authorization: "Bearer qualquer" };
  return {
    eventos,
    chamadasIa: () => chamadasIa,
    estrutura: () => estrutura,
    perfilGravado: () => perfilGravado,
    sugerir: async () => (await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...headers, "content-type": "application/pdf", "x-confirmo-envio-ia": "1" }, payload: PDF })).json(),
    pedir: (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers, payload }),
  };
}

const MENSAL = { nome: "Mensalidade", dia: 12, tipo: "externa" };
const PEDIDO = { titulo: "Contrato FICTÍCIO", empresa: CONTRATANTE, assinadoEm: "2026-10-26", vigenciaInicio: "2026-10-26", vigenciaFim: "2029-05-12", etapas: [MENSAL] };

test("T2: 1º modelo omite as etapas com data -> 2º é tentado uma vez; [] é aceito e gera o aviso", async () => {
  const t = montar([{ titulo: "Fictício", etapas: [MENSAL] }, { titulo: "Fictício", etapas: [MENSAL], etapasPontuais: [] }]);
  const r = await t.sugerir();
  assert.equal(t.chamadasIa(), 2);
  assert.deepEqual(r.avisos, [SEM]);
  assert.deepEqual(t.eventos.map((e) => [e.ok, e.incompleta, e.etapasPontuais?.recebidas]), [[true, true, "ausente"], [true, undefined, 0]]);

  const direto = montar([{ titulo: "Fictício", etapasPontuais: [] }]);
  assert.deepEqual((await direto.sugerir()).avisos, [SEM]);
  assert.equal(direto.chamadasIa(), 1, "[] não é omissão");
});

test("T3: DD/MM/AAAA e tipo em qualquer caixa são convertidos; 2026-13-01 não derruba o resto", async () => {
  const t = montar([{ titulo: "Fictício", etapasPontuais: [
    { nome: "A", data: "09/10/2026", tipo: "Interna" }, { nome: "B", data: "2026-10-23", tipo: "EXTERNA" }, { nome: "C", data: "2026-13-01", tipo: "interna" }] }]);
  const r = await t.sugerir();
  assert.equal(r.titulo, "Fictício");
  assert.deepEqual(r.etapasPontuais, [{ nome: "A", data: "2026-10-09", tipo: "interna" }, { nome: "B", data: "2026-10-23", tipo: "externa" }]);
  assert.deepEqual(r.avisos, [
    "Não achei no texto lido: as datas de 2 etapas. Pode estar escrito de outra forma ou ter sido calculado pela IA; confira no documento.", // o PDF do teste não traz essas datas
    "1 item da IA foi descartado por formato inválido.", "2 itens tiveram data ou tipo convertidos. Confira antes de cadastrar."]);
  assert.equal(t.chamadasIa(), 1);
});

test("T4: perfil gravado e primeira mensalidade em 12/12/2026; sem escolher o mês, 12/01/2027", async () => {
  const t = montar();
  const r = await t.pedir("POST", "/adm/importacoes", { ...PEDIDO, perfilId: PERFIL, iniciarEm: "2026-12" });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(t.perfilGravado(), PERFIL);
  const prazos = prazosDaEtapa(t.estrutura()[0]!.etapas[0]!);
  assert.deepEqual([prazos[0], prazos[1], prazos.length], ["2026-12-12", "2027-01-12", 30]);
  assert.deepEqual((await t.pedir("GET", `/adm/contratos/${r.json().codigo}/perfil-novale`)).json(), { perfilId: PERFIL });

  const padrao = montar();
  assert.equal((await padrao.pedir("POST", "/adm/importacoes", PEDIDO)).statusCode, 201);
  assert.equal(prazosDaEtapa(padrao.estrutura()[0]!.etapas[0]!)[0], "2027-01-12");
  assert.equal(padrao.perfilGravado(), null);
  assert.equal(t.chamadasIa() + padrao.chamadasIa(), 0);
});

test("T5: leitura de mensagem usa o contrato e o perfil gravados e não chama a IA", async () => {
  const t = montar();
  const { codigo } = (await t.pedir("POST", "/adm/importacoes", { ...PEDIDO, perfilId: PERFIL })).json();
  const texto = ["Dia 1: relatório pela Novale", "Dia 2: aprovação pela Empresa Beta Industria", "Dia 3: nota pela contratada", "Dia 4: reunião mensal", "Dia 5: envio pela Alfa", "Dia 6: envio pela Novale Filial Teste"].join("\n");
  const r = await t.pedir("POST", `/adm/contratos/${codigo}/series/interpretar`, { texto });
  assert.deepEqual(r.json().propostas.map((p: { tipo: string | null }) => p.tipo), ["interna", "externa", "interna", null, null, "interna"]);
  assert.equal(t.chamadasIa(), 0);
  assert.equal(t.eventos.length, 0);
});

test("T6: uma extração soma 1 por modelo tentado, igual ao número de linhas uso_ia", async () => {
  const usados = async (t: ReturnType<typeof montar>) => (await t.pedir("GET", "/adm/importacoes/uso-ia")).json().uso.usados;
  const um = montar([{ titulo: "F", etapasPontuais: [] }]);
  await um.sugerir();
  assert.deepEqual([await usados(um), um.eventos.length, um.chamadasIa()], [1, 1, 1]);
  await um.sugerir(); // mesmo PDF: vem do cache
  assert.deepEqual([await usados(um), um.chamadasIa()], [1, 1]);
  const dois = montar([{ titulo: "F" }, { titulo: "F", etapasPontuais: [] }]);
  await dois.sugerir();
  assert.deepEqual([await usados(dois), dois.eventos.length, dois.chamadasIa()], [2, 2, 2]);
});
