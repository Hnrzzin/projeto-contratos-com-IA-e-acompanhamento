import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { DadosEnvio, RepositorioEnvio } from "../envio/tipos-envio.js";
import type { RepositorioLinks, Armazenamento } from "../empresa/tipos-empresa.js";
import { montarDosDados, prazosDaEtapa, sugerirFimDaVigencia } from "./sugestao.js";
import { simularIA, textoDoContrato } from "../pdf/ia-simulada.js";
import type { ServicoDados } from "../ia/servico.js";
import { calcularAvisos, calcularAvisosVigencia, type ContratoVigencia, type EtapaAberta, type LinhaEtapa, type ModuloNovo, type RepositorioAcomp } from "./tipos-acomp.js";

const CID = "11111111-1111-4111-8111-111111111111";
const HOJE = Date.parse("2026-12-16T12:00:00Z");
const F1 = "22222222-2222-4222-8222-222222222222";

// Leitura como a de uma IA real (com datas e parcelas); o modo simulado do sistema não traz nada disso.
const lidoPorIA: ServicoDados = { async dadosDoContrato(c) { return { dados: simularIA(textoDoContrato(c)), fonte: "anthropic" }; } };

function montar(perfil: { id: string; nome: string } | null = null) {
  let assinado = false;
  let fim: string | null = null;
  const vigencias: ContratoVigencia[] = [];
  let confirmada: string | null = null;
  let estrutura: ModuloNovo[] = [];
  const etapas: LinhaEtapa[] = [];
  const cobrancas: string[] = [];
  const envio = {
    async espelhoDoContrato({ codigo: c }: { codigo: string }) { return c === "CTR-002" ? { contratoId: CID, empresaId: "e1" } : null; },
    async perfilNovale() { return perfil; },
    async contratante() { return null; },
    async dados(): Promise<DadosEnvio> { return { pdf: null, link: null, assinado: assinado ? { nome: "a.pdf", versao: 1, em: "x", hash: null } : null }; },
  } as unknown as RepositorioEnvio;
  const repo: RepositorioAcomp = {
    async confirmacao() { return confirmada; },
    async confirmarAssinaturas(_i, q) { confirmada = q.toISOString(); },
    async temModulos() { return estrutura.length > 0; },
    async fimDaVigencia() { return fim; },
    async definirFimDaVigencia(_i, d) { fim = d; },
    async vigencias() { return vigencias; },
    async criarEstrutura(_i, m) {
      estrutura = m;
      let n = 0;
      for (const mod of m) for (const e of mod.etapas) {
        const serie = e.recorrencia && e.recorrencia !== "nenhuma" ? `s${++n}` : null;
        for (const prazo of prazosDaEtapa(e)) etapas.push({ id: `e${etapas.length + 1}`, moduloNumero: mod.numero, moduloNome: mod.nome, nome: e.nome, tipo: e.tipo, recorrencia: e.recorrencia ?? "nenhuma", serieId: serie, prazo, concluida: false, responsavel: null, ultimaCobranca: null });
      }
    },
    async listar() { return etapas; },
    async funcionarios() { return [{ id: F1, nome: "Fulano" }]; },
    async modulos() { return estrutura.map((m) => ({ id: `m${m.numero}`, numero: m.numero, nome: m.nome })); },
    async arquivadas() { return []; },
    async criarEtapa() { return "ok"; },
    async editarEtapa() { return "ok"; },
    async arquivarEtapa() { return "ok"; },
    async observar() { return "ok"; },
    async registro() { return { historico: [], observacoes: [] }; },
    async atribuir(id, f) {
      const e = etapas.find((x) => x.id === id);
      if (!e) return "etapa_inexistente";
      if (f !== null && f !== F1) return "funcionario_invalido";
      for (const x of etapas) if (x.id === id || (e.serieId && x.serieId === e.serieId)) x.responsavel = f ? { id: f, nome: "Fulano" } : null;
      return "ok";
    },
    async criarSerie(_i, e) {
      const serie = `s${etapas.length + 100}`;
      for (const prazo of prazosDaEtapa({ ...e, recorrencia: "mensal" })) etapas.push({ id: `e${etapas.length + 1}`, moduloNumero: 9, moduloNome: "Etapas recorrentes", nome: `${e.nome} — ${prazo.slice(5, 7)}/${prazo.slice(0, 4)}`, tipo: e.tipo, recorrencia: "mensal", serieId: serie, prazo, concluida: false, responsavel: null, ultimaCobranca: null });
      return serie;
    },
    async editarSerie(id, p) {
      const l = etapas.filter((x) => x.serieId === id);
      if (l.length === 0) return "serie_inexistente";
      const abertas = l.filter((x) => !x.concluida);
      if (abertas.length === 0) return "sem_abertas";
      for (const x of abertas) {
        if (p.nome) x.nome = `${p.nome} — ${x.prazo!.slice(5, 7)}/${x.prazo!.slice(0, 4)}`;
        if (p.tipo) x.tipo = p.tipo;
        if (p.dia) x.prazo = `${x.prazo!.slice(0, 8)}${String(p.dia).padStart(2, "0")}`;
      }
      return "ok";
    },
    async removerSerie(id) {
      const l = etapas.filter((x) => x.serieId === id);
      if (l.length === 0) return "serie_inexistente";
      for (const x of l.filter((y) => !y.concluida)) etapas.splice(etapas.indexOf(x), 1);
      return { removidas: l.filter((y) => !y.concluida).length, mantidas: l.filter((y) => y.concluida).length };
    },
    async concluirPeloAdm(id) { const e = etapas.find((x) => x.id === id); if (!e) return "etapa_inexistente"; if (e.concluida) return "ja_concluida"; e.concluida = true; return "ok"; },
    async registrarCobranca(id) { if (!etapas.some((x) => x.id === id)) return false; cobrancas.push(id); return true; },
    async abertas(f) { return etapas.filter((x) => !f || x.responsavel?.id === f).map((x): EtapaAberta => ({ ...x, contrato: "CTR-002" })); },
  };
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; },
    async funcionarioPorEmail() { return { id: F1, ativo: true, perfilId: "u-f" }; },
  } as unknown as CadastroAcesso;
  const vazio = {} as unknown as RepositorioLinks;
  const banco = criarBancoSimulado();
  const app = criarApp(banco, false, { gateway, cadastro }, { repositorio: vazio, armazenamento: {} as Armazenamento }, undefined, { repositorio: envio }, { repositorio: repo, agora: () => HOJE }, lidoPorIA);
  const adm = { authorization: "Bearer tok-adm" };
  const func = { authorization: "Bearer tok-func" };
  return { vigencias, app, adm, func, etapas, cobrancas, receber: () => { assinado = true; }, banco };
}

test("sem login 401 e funcionário 403 nas rotas do ADM; ADM 403 nos avisos do funcionário", async () => {
  const { app, func, adm } = montar();
  const rotas = [["GET", "/adm/contratos/CTR-002/acompanhamento"], ["POST", "/adm/contratos/CTR-002/assinaturas-completas"], ["POST", "/adm/contratos/CTR-002/acompanhamento/gerar"],
    ["PUT", "/adm/etapas/e1/responsavel"], ["POST", "/adm/etapas/e1/cobranca"], ["GET", "/adm/avisos"]] as const;
  for (const [m, u] of rotas) {
    assert.equal((await app.inject({ method: m, url: u, payload: m === "GET" ? undefined : {} })).statusCode, 401, u);
    assert.equal((await app.inject({ method: m, url: u, headers: func, payload: m === "GET" ? undefined : {} })).statusCode, 403, u);
  }
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/avisos" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/avisos", headers: adm })).statusCode, 403);
});

test("o acompanhamento só nasce depois do assinado recebido e da confirmação das duas assinaturas", async () => {
  const { app, adm, receber } = montar();
  const post = (u: string) => app.inject({ method: "POST", url: u, headers: adm, payload: {} });
  assert.equal((await post("/adm/contratos/CTR-002/assinaturas-completas")).statusCode, 409, "sem assinado");
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 409, "sem confirmação");
  assert.equal((await post("/adm/contratos/CTR-999/assinaturas-completas")).statusCode, 404);
  receber();
  const g = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm });
  assert.deepEqual(g.json(), { assinadoRecebido: true, confirmadaEm: null, gerado: false, funcionarios: [], etapas: [], modulos: [], arquivadas: [] });
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 409);
  assert.equal((await post("/adm/contratos/CTR-002/assinaturas-completas")).statusCode, 204);
  assert.equal((await post("/adm/contratos/CTR-002/assinaturas-completas")).statusCode, 204, "repetir não muda nada");
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 201);
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 409, "não monta duas vezes");
});

test("delegar: série recorrente vai inteira; funcionário inválido 422; etapa inexistente 404; cobrança", async () => {
  const { app, adm, etapas, cobrancas, receber } = montar();
  receber();
  const post = (u: string) => app.inject({ method: "POST", url: u, headers: adm, payload: {} });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  await post("/adm/contratos/CTR-002/acompanhamento/gerar");
  await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/series", headers: adm, payload: { nome: "Emitir nota", tipo: "interna", dia: 8, inicio: "2027-01", ate: "2027-06" } });
  const lista = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json();
  assert.equal(lista.gerado, true);
  assert.equal(lista.funcionarios[0].nome, "Fulano");
  const rec = etapas.find((e) => e.recorrencia === "mensal" && e.nome.startsWith("Emitir"))!;
  const mesmaSerie = etapas.filter((e) => e.serieId === rec.serieId);
  assert.ok(mesmaSerie.length >= 6);
  const put = (id: string, funcionarioId: unknown) => app.inject({ method: "PUT", url: `/adm/etapas/${id}/responsavel`, headers: adm, payload: { funcionarioId } });
  assert.equal((await put(rec.id, F1)).statusCode, 204);
  assert.ok(mesmaSerie.every((e) => e.responsavel?.id === F1));
  assert.equal((await put(rec.id, "outro")).statusCode, 422);
  assert.equal((await put(rec.id, 5)).statusCode, 422);
  assert.equal((await put("nao-existe", F1)).statusCode, 404);
  assert.equal((await put(rec.id, null)).statusCode, 204);
  assert.ok(mesmaSerie.every((e) => e.responsavel === null));
  assert.equal((await post(`/adm/etapas/${rec.id}/cobranca`)).statusCode, 204);
  assert.equal((await post("/adm/etapas/nao-existe/cobranca")).statusCode, 404);
  assert.deepEqual(cobrancas, [rec.id]);
});

test("avisos: ADM vê tudo; funcionário só o que é dele", async () => {
  const { app, adm, func, etapas, receber } = montar();
  receber();
  const post = (u: string) => app.inject({ method: "POST", url: u, headers: adm, payload: {} });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  await post("/adm/contratos/CTR-002/acompanhamento/gerar");
  etapas.forEach((e, i) => (e.prazo = i === 0 ? "2026-12-13" : i === 1 ? "2026-12-16" : i === 2 ? "2026-12-18" : "2027-06-01"));
  const todos = (await app.inject({ method: "GET", url: "/adm/avisos", headers: adm })).json();
  assert.deepEqual(todos.map((a: { tipo: string }) => a.tipo), ["atrasada", "hoje", "proxima"]);
  assert.equal(todos[0].mensagem.includes("atrasada há 3 dias"), true);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/avisos", headers: func })).json().length, 0);
  await app.inject({ method: "PUT", url: `/adm/etapas/${etapas[1]!.id}/responsavel`, headers: adm, payload: { funcionarioId: F1 } });
  const meus = (await app.inject({ method: "GET", url: "/funcionario/avisos", headers: func })).json();
  assert.equal(meus.length, 1);
  assert.equal("cobrar" in meus[0], false);
  // D-139: atrasada há 4 e 7 dias sai do sino (ADM e funcionário), mas o "Hoje" do ADM (?atrasadas=todas) lista as duas.
  etapas[0]!.prazo = "2026-12-12";
  etapas[3]!.prazo = "2026-12-09";
  await app.inject({ method: "PUT", url: `/adm/etapas/${etapas[0]!.id}/responsavel`, headers: adm, payload: { funcionarioId: F1 } });
  const sino = (await app.inject({ method: "GET", url: "/adm/avisos", headers: adm })).json();
  assert.deepEqual(sino.map((a: { tipo: string }) => a.tipo), ["hoje", "proxima"]);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/avisos", headers: func })).json().length, 1);
  const hoje = (await app.inject({ method: "GET", url: "/adm/avisos?atrasadas=todas", headers: adm })).json();
  assert.deepEqual(hoje.map((a: { tipo: string; dias: number }) => `${a.tipo}${a.tipo === "atrasada" ? a.dias : ""}`), ["atrasada7", "atrasada4", "hoje", "proxima"]);
  assert.equal((await app.inject({ method: "GET", url: "/adm/avisos?atrasadas=todas", headers: func })).statusCode, 403);
  // "Hoje" do funcionário (?atrasadas=todas): só as etapas dele, com a atrasada há 4 dias; o sino dele continua sem ela.
  const hojeFunc = (await app.inject({ method: "GET", url: "/funcionario/avisos?atrasadas=todas", headers: func })).json();
  assert.deepEqual(hojeFunc.map((a: { tipo: string; dias: number }) => `${a.tipo}${a.tipo === "atrasada" ? a.dias : ""}`), ["atrasada4", "hoje"]);
  assert.equal("cobrar" in hojeFunc[0], false);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/avisos?atrasadas=todas", headers: adm })).statusCode, 403);
});

test("fim da vigência: o ADM preenche e corrige depois de montado o acompanhamento; data inválida, funcionário e contrato inexistente são recusados", async () => {
  const { app, adm, func, receber } = montar();
  receber();
  const post = (u: string, payload: object = {}) => app.inject({ method: "POST", url: u, headers: adm, payload });
  const put = (u: string, payload: unknown, headers = adm) => app.inject({ method: "PUT", url: u, headers, payload: payload as object });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  await post("/adm/contratos/CTR-002/acompanhamento/gerar");
  const fim = async () => (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json().fimVigencia;
  assert.equal(await fim(), null);
  assert.equal((await put("/adm/contratos/CTR-002/vigencia-fim", { fimVigencia: "2029-10-20" })).statusCode, 204);
  assert.equal(await fim(), "2029-10-20");
  assert.equal((await put("/adm/contratos/CTR-002/vigencia-fim", { fimVigencia: "2030-01-31" })).statusCode, 204);
  assert.equal(await fim(), "2030-01-31");
  assert.equal((await put("/adm/contratos/CTR-002/vigencia-fim", { fimVigencia: "2030-02-31" })).statusCode, 422);
  assert.equal((await put("/adm/contratos/CTR-002/vigencia-fim", {})).statusCode, 422);
  assert.equal((await put("/adm/contratos/CTR-002/vigencia-fim", { fimVigencia: "2031-01-01" }, func)).statusCode, 403);
  assert.equal((await put("/adm/contratos/NAO-EXISTE/vigencia-fim", { fimVigencia: "2031-01-01" })).statusCode, 404);
  assert.equal(await fim(), "2030-01-31", "recusas não alteram o fim");
});

test("calcularAvisos: dias corridos, 3 dias de antecedência, externa vira cobrança, concluída e sem prazo ficam de fora", () => {
  const base = { moduloNumero: 1, moduloNome: "M", nome: "X", tipo: "interna", recorrencia: "nenhuma", serieId: null, concluida: false, responsavel: null, ultimaCobranca: null, contrato: "CTR-001" } as const;
  const e = (id: string, prazo: string | null, extra: Partial<EtapaAberta> = {}): EtapaAberta => ({ ...base, id, prazo, ...extra });
  const a = calcularAvisos([e("1", "2026-12-19"), e("2", "2026-12-20"), e("3", null), e("4", "2026-12-17", { concluida: true }), e("5", "2026-12-17", { tipo: "externa" }), e("6", "2026-12-15", { tipo: "externa" })], HOJE);
  assert.deepEqual(a.map((x) => x.etapaId), ["6", "5", "1"]);
  assert.equal(a[2]!.mensagem, "faltam 3 dias.");
  assert.match(a[1]!.mensagem, /^Cobrar amanhã: vence amanhã\./);
  assert.match(a[0]!.mensagem, /^Cobrar: atrasada há 1 dia\./);
});

test("calcularAvisos: atrasada fica no sino até 3 dias depois do prazo; com 4 dias sai (segue em Acompanhamento)", () => {
  const base = { moduloNumero: 1, moduloNome: "M", nome: "X", tipo: "interna", recorrencia: "nenhuma", serieId: null, concluida: false, responsavel: null, ultimaCobranca: null, contrato: "CTR-001" } as const;
  const hoje = Date.parse("2027-02-10T12:00:00Z");
  const a = calcularAvisos([{ ...base, id: "d3", prazo: "2027-02-07" }, { ...base, id: "d4", prazo: "2027-02-06" }] as never, hoje);
  assert.deepEqual(a.map((x) => x.etapaId), ["d3"]);
  assert.equal(a[0]!.dias, 3);
});

test("calcularAvisos: com todasAtrasadas (\"Hoje\" do ADM) lista a atrasada há 3, 4, 7 e 30 dias; sem a opção, só a de 3 (D-139)", () => {
  const base = { moduloNumero: 1, moduloNome: "M", nome: "X", tipo: "interna", recorrencia: "nenhuma", serieId: null, concluida: false, responsavel: null, ultimaCobranca: null, contrato: "CTR-001" } as const;
  const hoje = Date.parse("2027-02-10T12:00:00Z");
  const etapas = [["d3", "2027-02-07"], ["d4", "2027-02-06"], ["d7", "2027-02-03"], ["d30", "2027-01-11"]].map(([id, prazo]) => ({ ...base, id, prazo }));
  assert.deepEqual(calcularAvisos(etapas as never, hoje).map((x) => x.etapaId), ["d3"]);
  const todas = calcularAvisos(etapas as never, hoje, true);
  assert.deepEqual(todas.map((x) => [x.etapaId, x.dias]), [["d30", 30], ["d7", 7], ["d4", 4], ["d3", 3]]);
  assert.equal(todas.every((x) => x.tipo === "atrasada"), true);
});

test("acompanhamento sai só dos dados lidos: entregas e parcelas com data, sem fluxo mensal inventado", () => {
  const dados = simularIA("Contratante: Teste Ltda. 6 módulos");
  const { modulos, faltou } = montarDosDados(dados, HOJE, null);
  assert.equal(modulos.length, 7, "6 entregas e os pagamentos");
  assert.ok(modulos.every((m) => m.etapas.every((e) => !e.recorrencia)));
  assert.deepEqual(modulos.at(-1)!.etapas.map((e) => e.tipo), ["externa", "externa", "externa", "externa"]);
  assert.deepEqual(faltou, []);
  const fim = sugerirFimDaVigencia(dados)!;
  const sexto = dados.cronograma[5]!.data.split("/").reverse().join("-");
  assert.equal(Number(fim.slice(0, 4)) * 12 + Number(fim.slice(5, 7)) - (Number(sexto.slice(0, 4)) * 12 + Number(sexto.slice(5, 7))), 30);

  const vazio = montarDosDados({ ...dados, modulos: [], cronograma: [], pagamentos: [] }, HOJE, null);
  assert.deepEqual(vazio.modulos.map((m) => [m.nome, m.etapas.length]), [["Etapas do contrato", 0]]);
  assert.equal(sugerirFimDaVigencia({ ...dados, cronograma: [] }), null);

  const mensal = { ...dados, modulos: [], cronograma: [], pagamentos: [{ descricao: "Mensalidade", data: "todo dia 12", valor: "" }] };
  assert.deepEqual(montarDosDados(mensal, HOJE, null).faltou, ["Mensalidade no dia 12: informe o fim da vigência"]);
  const e = montarDosDados(mensal, HOJE, "2027-03-31").modulos[0]!.etapas[0]!;
  assert.deepEqual(prazosDaEtapa(e), ["2027-01-12", "2027-02-12", "2027-03-12"]);
});

test("etapas recorrentes: criar, alterar só as abertas, remover mantendo as concluídas; só ADM e depois das assinaturas", async () => {
  const { app, adm, func, etapas, receber } = montar();
  const nova = { nome: "Relatório mensal", tipo: "interna", dia: 5, inicio: "2027-01", ate: "2027-04" };
  const post = (corpo: unknown, h = adm) => app.inject({ method: "POST", url: "/adm/contratos/CTR-002/series", headers: h, payload: corpo as object });
  assert.equal((await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/series", payload: nova })).statusCode, 401);
  assert.equal((await post(nova, func as typeof adm)).statusCode, 403);
  assert.equal((await post(nova)).statusCode, 409, "antes das assinaturas");
  receber();
  await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/assinaturas-completas", headers: adm });
  for (const ruim of [{ ...nova, dia: 29 }, { ...nova, dia: 0 }, { ...nova, dia: 5.5 }, { ...nova, tipo: "x" }, { ...nova, nome: "  " }, { ...nova, inicio: "2027-13" }, { ...nova, ate: "2026-12" }, { ...nova, ate: "2032-12" }])
    assert.equal((await post(ruim)).statusCode, 422, JSON.stringify(ruim));
  const r = await post(nova);
  assert.equal(r.statusCode, 201);
  const serieId = r.json().serieId as string;
  const serie = () => etapas.filter((x) => x.serieId === serieId);
  assert.deepEqual(serie().map((x) => x.prazo), ["2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05"]);
  serie()[0]!.concluida = true;
  const put = (corpo: unknown, id = serieId) => app.inject({ method: "PUT", url: `/adm/series/${id}`, headers: adm, payload: corpo as object });
  assert.equal((await put({})).statusCode, 422);
  assert.equal((await put({ dia: 31 })).statusCode, 422);
  assert.equal((await put({ dia: 10, nome: "Relatório", tipo: "externa" }, "nao-existe")).statusCode, 404);
  assert.equal((await put({ dia: 10, nome: "Relatório", tipo: "externa" })).statusCode, 204);
  assert.deepEqual(serie().map((x) => x.prazo), ["2027-01-05", "2027-02-10", "2027-03-10", "2027-04-10"], "a concluída não muda");
  assert.equal(serie()[1]!.tipo, "externa");
  assert.equal(serie()[0]!.tipo, "interna");
  assert.equal((await app.inject({ method: "PUT", url: `/adm/series/${serieId}`, headers: func, payload: { dia: 3 } })).statusCode, 403);
  const del = await app.inject({ method: "DELETE", url: `/adm/series/${serieId}`, headers: adm });
  assert.deepEqual(del.json(), { removidas: 3, mantidas: 1 });
  assert.equal(serie().length, 1);
  assert.equal((await put({ dia: 3 })).statusCode, 409, "só restou a concluída");
  assert.equal((await app.inject({ method: "DELETE", url: "/adm/series/nao-existe", headers: adm })).statusCode, 404);
});

test("aviso de etapa externa diz se já foi cobrada e há quantos dias", async () => {
  const dia = 24 * 3600 * 1000;
  const agora = Date.parse("2027-02-10T12:00:00Z");
  const base = { contrato: "CTR-1", moduloNumero: 1, tipo: "externa" as const, concluida: false, responsavel: null };
  const a = calcularAvisos(
    [
      { ...base, id: "a", nome: "Aprovação do relatório", prazo: "2027-02-08", ultimaCobranca: null },
      { ...base, id: "b", nome: "Pagamento", prazo: "2027-02-09", ultimaCobranca: new Date(agora - 2 * dia).toISOString() },
      { ...base, id: "c", nome: "Nota", prazo: "2027-02-10", ultimaCobranca: new Date(agora).toISOString() },
    ] as never,
    agora,
  );
  assert.match(a.find((x) => x.etapaId === "a")!.mensagem, /Ainda não cobrada\.$/);
  assert.match(a.find((x) => x.etapaId === "b")!.mensagem, /Última cobrança há 2 dias\.$/);
  assert.match(a.find((x) => x.etapaId === "c")!.mensagem, /Cobrada hoje\.$/);
});

test("confirmadas as duas assinaturas, o contrato passa a Assinada", async () => {
  const { app, adm, receber, banco } = montar();
  const post = (url: string) => app.inject({ method: "POST", url, headers: adm });
  const ler = async () => (await app.inject({ method: "GET", url: "/contratos/CTR-002" })).json().assinatura;
  receber();
  const antes = await ler();
  assert.notEqual(antes, "Assinada");
  assert.equal((await post("/adm/contratos/CTR-002/assinaturas-completas")).statusCode, 204);
  assert.equal((await banco.buscarContrato("CTR-002"))!.assinatura, "Assinada");
});

test("leitura de mensagem usa a contratante e o perfil do contrato; sem perfil, só o que dá para reconhecer", async () => {
  for (const perfil of [{ id: "p1", nome: "T8" }, null]) {
    const { app, adm, func, banco } = montar(perfil);
    const contratante = (await banco.buscarContrato("CTR-002"))!.empresa;
    const nomes = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/series/reconhecidos", headers: adm });
    assert.deepEqual(nomes.json(), { contratante, perfil: perfil?.nome ?? null });
    assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/series/reconhecidos", headers: func })).statusCode, 403);
    const r = await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/series/interpretar", headers: adm, payload: { texto: `Dia 3: envio pela T8\nDia 8: aprovação pela ${contratante}` } });
    assert.deepEqual(r.json().propostas.map((p: { tipo: string | null }) => p.tipo), [perfil ? "interna" : null, "externa"]);
  }
});

test("lista de contratos: etapa sem responsável aparece e o fim da vigência fica no contrato", async () => {
  const { app, adm, func, receber, banco } = montar();
  receber();
  const post = (u: string, payload: object = {}) => app.inject({ method: "POST", url: u, headers: adm, payload });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  await post("/adm/contratos/CTR-002/acompanhamento/gerar", { fimVigencia: "2027-11-30" });
  assert.equal((await banco.buscarContrato("CTR-002"))!.vigenciaAte, "2027-11-30");
  assert.equal((await app.inject({ method: "GET", url: "/adm/proximas-etapas", headers: func })).statusCode, 403);
  const l = (await app.inject({ method: "GET", url: "/adm/proximas-etapas", headers: adm })).json();
  assert.ok(l.length > 0);
  assert.deepEqual(Object.keys(l[0]).sort(), ["contrato", "etapa", "funcionario", "prazo"]);
  assert.equal(l[0].funcionario, "Sem responsável");
});

test("sugestão do fim (D-142, P-89 opção A): sem Módulo 6 nada é sugerido, mesmo com período \"de X a Y\" na cláusula", () => {
  const com = (texto: string) => sugerirFimDaVigencia({ cronograma: [], clausulas: [{ titulo: "Prazo", itens: [texto] }] } as unknown as Parameters<typeof sugerirFimDaVigencia>[0]);
  assert.equal(com("O contrato vigora de 01/12/2026 a 30/11/2027. Etapas: protótipo em 15/12/2026."), null);
  assert.equal(com("A vigência será de 01/12/2026 até 30/11/2027."), null);
  assert.equal(com("O contrato vigora por 12 meses a partir de 01/12/2026."), null);
  // Com Módulo 6 a regra continua: entrega + 30 meses.
  const com6 = sugerirFimDaVigencia({ cronograma: [{ n: 6, data: "15/03/2027" }], clausulas: [] } as unknown as Parameters<typeof sugerirFimDaVigencia>[0]);
  assert.equal(com6, "2029-09-15");
});

test("fim da vigência: sem data final fica vazio e sem aviso; com fim explícito continua igual (D-142)", async () => {
  // Rota: gerar sem fimVigencia deixa o fim vazio e a sugestão do quadro é nula (contrato sem Módulo 6 lido).
  const { app, adm, receber } = montar();
  receber();
  const post = (u: string, payload: object = {}) => app.inject({ method: "POST", url: u, headers: adm, payload });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 201);
  const q = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json();
  assert.equal(q.fimVigencia, null);
  // Aviso: contrato sem fim é ignorado; com fim explícito entra na janela de 30 dias antes e 3 depois, como antes.
  const hoje = Date.parse("2026-12-16T12:00:00Z");
  const c = (contrato: string, fim: string | null): ContratoVigencia => ({ contrato, titulo: "T", empresa: "Empresa ficticia", fim: fim as string });
  assert.deepEqual(calcularAvisosVigencia([c("SEM", null), c("VAZIO", ""), c("COM", "2027-01-15")], hoje).map((a) => a.contrato), ["COM"]);
});

test("T-079 (D-114): recorrente futura sai das listas e da próxima etapa, mas o quadro a recebe marcada; entra 3 dias antes", async () => {
  const { app, adm, receber } = montar();
  receber();
  const post = (u: string, payload: object = {}) => app.inject({ method: "POST", url: u, headers: adm, payload });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  await post("/adm/contratos/CTR-002/acompanhamento/gerar", { fimVigencia: "2027-11-30" });
  // HOJE = 16/12/2026: a de dezembro (dia 18, em 2 dias) já entra; janeiro em diante não
  await post("/adm/contratos/CTR-002/series", { nome: "Emitir nota", tipo: "interna", dia: 18, inicio: "2026-12", ate: "2027-03" });
  const quadro = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json() as { etapas: Array<{ nome: string; prazo: string; recorrencia: string; visivel: boolean }> };
  const emitir = quadro.etapas.filter((e) => e.nome.startsWith("Emitir"));
  assert.equal(emitir.length, 4, "o quadro recebe todas as repetições");
  assert.deepEqual(emitir.map((e) => [e.prazo, e.visivel]), [["2026-12-18", true], ["2027-01-18", false], ["2027-02-18", false], ["2027-03-18", false]]);
  assert.ok(quadro.etapas.filter((e) => e.recorrencia === "nenhuma").every((e) => e.visivel), "pontuais sempre visíveis");
  const prox = (await app.inject({ method: "GET", url: "/adm/proximas-etapas", headers: adm })).json() as Array<{ etapa: string; prazo: string }>;
  assert.deepEqual(prox.filter((e) => e.etapa.startsWith("Emitir")).map((e) => e.prazo), ["2026-12-18"]);
});

test("fim de vigência: aparece 30 dias antes e até 3 dias depois; fora disso não; só o ADM vê", async () => {
  const c = (contrato: string, fim: string): ContratoVigencia => ({ contrato, titulo: "T", empresa: "Empresa ficticia", fim });
  // HOJE = 2026-12-16
  const a = calcularAvisosVigencia([c("A", "2027-01-15"), c("B", "2027-01-16"), c("C", "2026-12-13"), c("D", "2026-12-12"), c("E", "2026-12-16"), c("F", "2026-12-17")], HOJE);
  assert.deepEqual(a.map((x) => x.contrato), ["C", "E", "F", "A"], "A (30 dias) entra, B (31) não, C (-3) entra, D (-4) não");
  assert.match(a[0]!.mensagem, /terminou há 3 dias/);
  assert.match(a[1]!.mensagem, /termina hoje/);
  assert.match(a[2]!.mensagem, /termina em 1 dia\./);
  const { app, adm, func, vigencias } = montar();
  vigencias.push(c("A", "2026-12-20"));
  assert.equal((await app.inject({ method: "GET", url: "/adm/avisos-vigencia" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/adm/avisos-vigencia", headers: func })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "GET", url: "/adm/avisos-vigencia", headers: adm })).json().map((x: { contrato: string; dias: number }) => [x.contrato, x.dias]), [["A", 4]]);
});

test("calendário .ics: ADM filtra por contrato e por funcionário (UUID); funcionário só o dele; sem login 401", async () => {
  const { app, adm, func, etapas, receber } = montar();
  receber();
  await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/assinaturas-completas", headers: adm, payload: {} });
  await app.inject({ method: "POST", url: "/adm/contratos/CTR-002/acompanhamento/gerar", headers: adm, payload: {} });
  assert.ok(etapas.length > 0);
  assert.equal((await app.inject({ method: "GET", url: "/adm/calendario.ics" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/adm/calendario.ics", headers: func })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/calendario.ics", headers: adm })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/adm/calendario.ics?funcionario=x", headers: adm })).statusCode, 422);
  const todos = await app.inject({ method: "GET", url: "/adm/calendario.ics", headers: adm });
  assert.equal(todos.statusCode, 200);
  assert.match(String(todos.headers["content-type"]), /text\/calendar/);
  assert.match(String(todos.headers["content-disposition"]), /attachment/);
  assert.ok((todos.body.match(/BEGIN:VEVENT/g) ?? []).length > 0);
  assert.equal(((await app.inject({ method: "GET", url: "/adm/calendario.ics?contrato=CTR-999", headers: adm })).body.match(/BEGIN:VEVENT/g) ?? []).length, 0);
  assert.equal((await app.inject({ method: "GET", url: "/funcionario/calendario.ics", headers: func })).statusCode, 200);
});

test("T-101: montar sem enviar o fim deixa o fim vazio; a regra de sugestão continua existindo e só vale se o ADM enviar o fim", async () => {
  const { app, adm, receber } = montar();
  receber();
  const post = (u: string, payload: object = {}) => app.inject({ method: "POST", url: u, headers: adm, payload });
  await post("/adm/contratos/CTR-002/assinaturas-completas");
  const antes = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json();
  assert.equal(antes.fimVigencia, null);
  assert.equal(await sugerirFimDaVigencia({ cronograma: [{ n: 6, data: "15/03/2027" }], clausulas: [] } as never), "2029-09-15", "a regra de sugestão continua existindo");
  assert.equal((await post("/adm/contratos/CTR-002/acompanhamento/gerar")).statusCode, 201);
  assert.equal(((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/acompanhamento", headers: adm })).json()).fimVigencia, null);
});
