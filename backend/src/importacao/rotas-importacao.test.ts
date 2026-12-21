import { ErroDominio } from "../tipos.js";
import { criarRepositorioAcomp } from "../acompanhamento/supabase-acomp.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { Armazenamento, RepositorioLinks } from "../empresa/tipos-empresa.js";
import type { DadosEnvio, RepositorioEnvio } from "../envio/tipos-envio.js";
import type { LinhaEtapa, ModuloNovo, RepositorioAcomp } from "../acompanhamento/tipos-acomp.js";
import { prazosDaEtapa } from "../acompanhamento/sugestao.js";
import { etapasDoModelo, validarPedido } from "./rotas-importacao.js";

const HOJE = Date.parse("2026-12-17T12:00:00Z");
const PERFIL = "33333333-3333-4333-8333-333333333333";
const CONTRATANTE = "44444444-4444-4444-8444-444444444444";
const PDF = Buffer.from("%PDF-1.4\n% fixture ficticia\n%%EOF\n", "latin1");

// Dados 100% fictícios (empresa, responsáveis e datas inventados).
const PEDIDO = {
  titulo: "Contrato de licenciamento de software (cópia fictícia)",
  empresa: "Empresa Beta Indústria Ltda.",
  codigoReferencia: "REF-0001",
  assinadoEm: "2026-11-30",
  vigenciaInicio: "2026-12-01",
  vigenciaFim: "2027-05-31",
  iniciarEm: "2027-01",
  etapas: [
    { nome: "Relatório de usuários", dia: 3, tipo: "interna", responsavel: "Responsável A" },
    { nome: "Aprovação pela contratante", dia: 8, tipo: "externa", responsavel: "Responsável B" },
    { nome: "Pagamento", dia: 15, tipo: "externa", responsavel: "Responsável B" },
  ],
};

function montar() {
  const falhas = new Set<string>();
  const falhar = (passo: string) => { if (falhas.delete(passo)) throw new Error("falha simulada"); }; // falha uma vez
  const espelhos = new Map<string, { contratoId: string; empresaId: string }>();
  const marcados: Array<Record<string, unknown>> = [];
  const perfis: Array<{ contratoId: string; perfilId: string }> = [];
  let confirmada: string | null = null;
  let estrutura: ModuloNovo[] = [];
  const etapas: Array<LinhaEtapa & { concluidaPor?: "adm" | "funcionario"; emNomeDe?: string }> = [];
  const observacoesAdm = new Map<string, string>();
  const assinados: Array<{ versao: number; caminho: string; nome: string; hash: string }> = [];
  const arquivos = new Map<string, Buffer>();
  const envio = {
    async espelhoDoContrato({ codigo: c }: { codigo: string }) { return espelhos.get(c) ?? null; },
    async garantirEspelho({ codigo: c }: { codigo: string }) {
      const ja = espelhos.get(c);
      if (ja && ja.contratoId !== `id-${c}`) throw new ErroDominio("O código já está ligado a outro contrato no Supabase.", 409);
      const e = { contratoId: `id-${c}`, empresaId: "e1" }; espelhos.set(c, e); return e;
    },
    async marcarImportado(id: string, d: Record<string, unknown>) { falhar("marcar"); marcados.push({ id, ...d }); },
    async ehPerfilNovale(id: string) { return id === PERFIL; },
    async definirPerfilNovale(contratoId: string, perfilId: string) { perfis.push({ contratoId, perfilId }); return "ok"; },
    async dados(): Promise<DadosEnvio> { return { pdf: null, link: null, assinado: null }; },
  } as unknown as RepositorioEnvio;
  const acomp = {
    async temModulos() { return estrutura.length > 0; },
    async confirmarAssinaturas(_i: string, q: Date) { falhar("confirmar"); confirmada = q.toISOString(); },
    async criarEstrutura(_i: string, m: ModuloNovo[]) {
      falhar("estrutura");
      estrutura = m;
      for (const e of m[0]!.etapas) for (const prazo of prazosDaEtapa(e))
        etapas.push({ id: `e${etapas.length + 1}`, moduloNumero: 1, moduloNome: "Rotina mensal", nome: e.nome, tipo: e.tipo, recorrencia: "mensal", serieId: "s", prazo, concluida: false, responsavel: e.responsavelNome ? { id: "", nome: e.responsavelNome } : null, ultimaCobranca: null });
    },
    async concluirPeloAdm(id: string, _q: Date, obs?: { texto: string; autor: { id: string; nome: string } }) {
      const e = etapas.find((x) => x.id === id);
      if (!e) return "etapa_inexistente";
      if (e.concluida) return "ja_concluida";
      e.concluida = true; e.concluidaPor = "adm"; e.emNomeDe = e.responsavel?.nome; if (obs) observacoesAdm.set(id, `${obs.texto}|${obs.autor.nome}`);
      return "ok";
    },
    async abertas() { return etapas.filter((x) => !x.concluida).map((x) => ({ ...x, contrato: "CTR-X" })); },
  } as unknown as RepositorioAcomp;
  const links = {
    async registrarVersaoAssinada(_c: string, caminho: string, hash: string, nome: string) { const versao = assinados.length + 1; assinados.push({ versao, caminho, nome, hash }); return versao; },
  } as unknown as RepositorioLinks;
  const armazenamento: Armazenamento = {
    async enviar(c, b) { arquivos.set(c, b); },
    async remover(c) { arquivos.delete(c); },
    async linkTemporario() { return "https://exemplo.invalid/x"; },
  };
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; },
    async funcionarioPorEmail() { return { id: "f1", ativo: true, perfilId: "u-f" }; },
  } as unknown as CadastroAcesso;
  const banco = criarBancoSimulado();
  const app = criarApp(banco, false, { gateway, cadastro }, { repositorio: links, armazenamento }, undefined, { repositorio: envio }, { repositorio: acomp, agora: () => HOJE });
  return { observacoesAdm, falhas, espelhar: (c: string) => { espelhos.set(c, { contratoId: "existente", empresaId: "e1" }); }, app, banco, etapas, marcados, perfis, assinados, arquivos, estrutura: () => estrutura, confirmada: () => confirmada, adm: { authorization: "Bearer tok-adm" }, func: { authorization: "Bearer tok-func" } };
}

test("rotas de importação: sem login 401, funcionário 403", async () => {
  const { app, func } = montar();
  for (const [m, u] of [["POST", "/adm/importacoes"], ["PUT", "/adm/importacoes/CTR-001/pdf"], ["POST", "/adm/etapas/e1/concluir"]] as const) {
    assert.equal((await app.inject({ method: m, url: u, payload: {} })).statusCode, 401, u);
    assert.equal((await app.inject({ method: m, url: u, headers: func, payload: {} })).statusCode, 403, u);
  }
});

test("validação: dia acima de 28, tipo inválido, vigência invertida, mais de 20 etapas", () => {
  const ruim = (mud: Record<string, unknown>) => assert.throws(() => validarPedido({ ...PEDIDO, ...mud }, HOJE), /./);
  ruim({ etapas: [{ ...PEDIDO.etapas[0], dia: 29 }] });
  ruim({ etapas: [{ ...PEDIDO.etapas[0], dia: 0 }] });
  ruim({ etapas: [{ ...PEDIDO.etapas[0], tipo: "outra" }] });
  // responsável em branco agora é aceito (etapas lidas da IA não têm responsável; a delegação vem depois)
  ruim({ etapas: Array.from({ length: 21 }, () => ({ nome: "X", dia: 3, tipo: "interna", responsavel: "A" })) });
  ruim({ vigenciaFim: "2026-01-01" });
  ruim({ assinadoEm: "2026-02-30" });
  ruim({ iniciarEm: "2027-13" });
  ruim({ iniciarEm: "2028-01" });
  ruim({ titulo: "" });
  assert.equal(validarPedido({ ...PEDIDO, iniciarEm: undefined }, HOJE).iniciarEm, "2027-01", "padrão = próximo mês");
});

test("modelo mensal: do mês de início ao fim da vigência, respeitando o dia e o limite de repetições", () => {
  const e = etapasDoModelo(validarPedido(PEDIDO, HOJE));
  assert.deepEqual(prazosDaEtapa(e[0]!), ["2027-01-03", "2027-02-03", "2027-03-03", "2027-04-03", "2027-05-03"]);
  assert.equal(prazosDaEtapa(e[2]!).at(-1), "2027-05-15");
  const longo = etapasDoModelo(validarPedido({ ...PEDIDO, vigenciaFim: "2040-12-31" }, HOJE));
  assert.equal(prazosDaEtapa(longo[0]!).length, 60);
});

test("importar: contrato entra como Assinada/importado, com assinaturas confirmadas e cronograma por nome; PDF fica guardado", async () => {
  const t = montar();
  const r = await t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: PEDIDO });
  assert.equal(r.statusCode, 201);
  const { codigo } = r.json();
  const c = await t.banco.buscarContrato(codigo);
  assert.equal(c?.assinatura, "Assinada");
  assert.equal(c?.origem, "importado");
  assert.equal(c?.vigenciaAte, "2027-05-31");
  assert.equal(c?.codigoReferencia, "REF-0001");
  assert.equal(t.marcados.length, 1);
  assert.equal(t.confirmada(), new Date(HOJE).toISOString());
  assert.equal(t.etapas.length, 15);
  assert.ok(t.etapas.every((e) => e.responsavel && e.responsavel.id === ""), "responsável só com nome");
  assert.equal(t.etapas.filter((e) => e.responsavel?.nome === "Responsável B").length, 10);
  assert.ok(!JSON.stringify(t.estrutura()).includes("valor"), "sem valores");

  const ruim = await t.app.inject({ method: "PUT", url: `/adm/importacoes/${codigo}/pdf`, headers: { ...t.adm, "content-type": "application/pdf" }, payload: Buffer.from("não é pdf") });
  assert.equal(ruim.statusCode, 422);
  const ok = await t.app.inject({ method: "PUT", url: `/adm/importacoes/${codigo}/pdf`, headers: { ...t.adm, "content-type": "application/pdf", "x-nome-arquivo": encodeURIComponent("Contrato assinado.pdf") }, payload: PDF });
  assert.equal(ok.statusCode, 201);
  assert.equal(t.assinados.length, 1);
  assert.equal(t.assinados[0]!.nome, "Contrato assinado.pdf");
  assert.equal(t.arquivos.size, 1);
  assert.equal(t.assinados[0]!.hash.length, 64);
  // contrato que não é importado não aceita este envio
  assert.equal((await t.app.inject({ method: "PUT", url: "/adm/importacoes/CTR-001/pdf", headers: { ...t.adm, "content-type": "application/pdf" }, payload: PDF })).statusCode, 404);
  // PDF de funcionário
  assert.equal((await t.app.inject({ method: "PUT", url: `/adm/importacoes/${codigo}/pdf`, headers: { ...t.func, "content-type": "application/pdf" }, payload: PDF })).statusCode, 403);
});

test("ADM conclui em nome do responsável uma vez; some dos avisos; segunda vez 409; inexistente 404", async () => {
  const t = montar();
  await t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: PEDIDO });
  assert.equal((await t.app.inject({ method: "POST", url: "/adm/etapas/e1/concluir", headers: t.adm })).statusCode, 204);
  assert.equal(t.etapas[0]!.concluidaPor, "adm");
  assert.equal(t.etapas[0]!.emNomeDe, "Responsável A");
  assert.equal((await t.app.inject({ method: "POST", url: "/adm/etapas/e1/concluir", headers: t.adm })).statusCode, 409);
  assert.equal((await t.app.inject({ method: "POST", url: "/adm/etapas/nao/concluir", headers: t.adm })).statusCode, 404);
  const avisos = (await t.app.inject({ method: "GET", url: "/adm/avisos", headers: t.adm })).json() as Array<{ etapaId: string; responsavel: string | null }>;
  assert.ok(!avisos.some((a) => a.etapaId === "e1"));
  assert.ok(avisos.every((a) => a.responsavel), "o sino mostra o responsável pelo nome");
});

test("não reaproveita contrato espelhado que já existe com o mesmo código", async () => {
  const t = montar();
  // espelho já existente para o próximo código do banco simulado
  const proximo = `CTR-${String((await t.banco.listarContratos()).length + 1).padStart(3, "0")}`;
  // simula o espelho prévio pelo próprio repositório da montagem
  t.espelhar(proximo);
  const r = await t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: PEDIDO });
  assert.equal(r.statusCode, 409);
  assert.equal(t.marcados.length, 0);
  assert.equal(t.etapas.length, 0);
});

test("sugestão por IA: só ADM, só PDF válido, não grava nada e devolve a sugestão do serviço", async () => {
  const t = montar();
  const chamados: number[] = [];
  const servico = { dadosDoContrato: async () => { throw new Error("não usado"); }, sugerirImportacao: async (b: Buffer) => { chamados.push(b.length); return { titulo: "Sugerido" }; } };
  const gateway = { async usuarioDoToken(k: string) { return k === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : k === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = { async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; }, async funcionarioPorEmail() { return { id: "f1", ativo: true, perfilId: "u-f" }; } } as unknown as CadastroAcesso;
  const arm: Armazenamento = { async enviar() {}, async remover() {}, async linkTemporario() { return "x"; } };
  const links = {} as unknown as RepositorioLinks;
  const envio = { async espelhoDoContrato() { return null; } } as unknown as RepositorioEnvio;
  const acomp = {} as unknown as RepositorioAcomp;
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, { repositorio: links, armazenamento: arm }, undefined, { repositorio: envio }, { repositorio: acomp, agora: () => HOJE }, servico);
  const h = { "content-type": "application/pdf" };
  assert.equal((await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: h, payload: PDF })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...h, ...t.func }, payload: PDF })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...h, ...t.adm }, payload: Buffer.from("texto") })).statusCode, 422);
  assert.equal((await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...h, ...t.adm }, payload: PDF })).statusCode, 409, "sem confirmar, o documento não vai à IA");
  const ok = await app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...h, ...t.adm, "x-confirmo-envio-ia": "1" }, payload: PDF });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json(), { titulo: "Sugerido" });
  assert.deepEqual(chamados, [PDF.length]);
  assert.equal((await app.inject({ method: "GET", url: "/contratos", headers: { authorization: "Bearer tok-adm" } })).json().length, (await criarBancoSimulado().listarContratos()).length, "nada foi criado");
});

test("sugestão por IA sem serviço de leitura de PDF (IA simulada) responde 409 claro", async () => {
  const t = montar();
  const r = await t.app.inject({ method: "POST", url: "/adm/importacoes/sugestao", headers: { ...t.adm, "content-type": "application/pdf" }, payload: PDF });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /não está ligada/);
});

test("importar sem etapas: cadastra o contrato assinado e não cria estrutura de acompanhamento", () => {
  const p = validarPedido({ titulo: "T", empresa: "E", assinadoEm: "2026-11-30", vigenciaInicio: "2026-12-01", vigenciaFim: "2027-05-31" }, Date.parse("2026-12-17T12:00:00Z"));
  assert.deepEqual(p.etapas, []);
  assert.deepEqual(etapasDoModelo(p), []);
});

// ---- Etapas com data (pontuais) ----
import { modulosDasPontuais } from "./rotas-importacao.js";

test("importação: etapas com data viram módulos por nome, ordenadas por data, e concluídas só se marcadas", () => {
  const p = validarPedido({ ...PEDIDO, etapas: [], pontuais: [
    { nome: "Entrega do Módulo 2", data: "2026-12-20", tipo: "interna", modulo: "Módulo 2" },
    { nome: "Validação do Módulo 2", data: "2026-12-10", tipo: "externa", modulo: "Módulo 2", concluida: true },
    { nome: "Primeira mensalidade", data: "2026-12-12", tipo: "externa" },
  ] }, HOJE);
  const m = modulosDasPontuais(p, 2);
  assert.deepEqual(m.map((x) => [x.numero, x.nome]), [[2, "Módulo 2"], [3, "Etapas do contrato"]]);
  assert.deepEqual(m[0]!.etapas.map((e) => [e.nome, e.concluida === true, e.recorrencia]), [["Validação do Módulo 2", true, "nenhuma"], ["Entrega do Módulo 2", false, "nenhuma"]]);
  assert.equal(m[1]!.etapas[0]!.prazo, "2026-12-12");
});

test("importação: etapa com data inválida, tipo inválido ou lista grande demais é recusada; responsável da mensal é opcional", () => {
  assert.throws(() => validarPedido({ ...PEDIDO, pontuais: [{ nome: "X", data: "2026-02-31", tipo: "interna" }] }, HOJE), /data/);
  assert.throws(() => validarPedido({ ...PEDIDO, pontuais: [{ nome: "X", data: "2026-12-01", tipo: "talvez" }] }, HOJE), /interna ou externa/);
  assert.throws(() => validarPedido({ ...PEDIDO, pontuais: Array.from({ length: 61 }, () => ({ nome: "X", data: "2026-12-01", tipo: "interna" })) }, HOJE), /até 60/);
  const p = validarPedido({ ...PEDIDO, etapas: [{ nome: "Relatório", dia: 3, tipo: "interna" }] }, HOJE);
  assert.equal(etapasDoModelo(p)[0]!.responsavelNome, undefined);
});

test("etapas concluídas e pendentes vão ao banco com os mesmos campos (o PostgREST exige)", async () => {
  let enviado: Record<string, unknown>[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    if (url.includes("/rpc/")) return Response.json({ code: "PGRST202" }, { status: 404 }); // banco sem a migração 11
    if (url.endsWith("/etapas")) { enviado = JSON.parse(String(init?.body)); return new Response("", { status: 201 }); }
    return new Response(JSON.stringify([{ id: "m1", numero: 1 }]), { status: 201 });
  }) as typeof fetch;
  await criarRepositorioAcomp({ url: "http://x.invalid", chaveServico: "s" }, f).criarEstrutura("c1", [
    { numero: 1, nome: "M1", descricao: "d", etapas: [
      { nome: "feita", tipo: "interna", prazo: "2026-11-30", recorrencia: "nenhuma", concluida: true },
      { nome: "aberta", tipo: "externa", prazo: "2027-01-15", recorrencia: "nenhuma" },
    ] },
  ]);
  assert.equal(enviado.length, 2);
  assert.deepEqual(Object.keys(enviado[0]!).sort(), Object.keys(enviado[1]!).sort());
  assert.equal(enviado[0]!.concluida, true);
  assert.equal(enviado[1]!.concluida, false);
  assert.equal(enviado[1]!.concluida_por, null);
});

test("importar com perfil Novale: válido grava; inválido ou de contratante não cria nada; ausente é aceito", async () => {
  const t = montar();
  const antes = (await t.banco.listarContratos()).length;
  const post = (perfilId?: unknown) => t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: { ...PEDIDO, perfilId } });
  for (const ruim of [CONTRATANTE, "nao-e-uuid", 7]) {
    const r = await post(ruim);
    assert.equal(r.statusCode, 422, String(ruim));
    assert.match(r.json().erro, /Perfil da Novale inválido/);
  }
  assert.equal((await t.banco.listarContratos()).length, antes);
  assert.equal(t.marcados.length, 0);
  assert.equal((await post()).statusCode, 201);
  assert.equal((await post("")).statusCode, 201);
  assert.equal(t.perfis.length, 0);
  const ok = await post(PERFIL);
  assert.equal(ok.statusCode, 201);
  assert.deepEqual(t.perfis, [{ contratoId: `id-${ok.json().codigo}`, perfilId: PERFIL }]);
});

test("mês da primeira mensalidade: padrão é o próximo; mês passado é aceito; inválido é recusado", () => {
  assert.equal(validarPedido({ ...PEDIDO, iniciarEm: undefined }, HOJE).iniciarEm, "2027-01");
  const passado = validarPedido({ ...PEDIDO, vigenciaInicio: "2026-10-01", iniciarEm: "2026-11" }, HOJE);
  assert.equal(passado.iniciarEm, "2026-11");
  assert.equal(etapasDoModelo(passado)[0]!.prazo, "2026-11-03");
  for (const iniciarEm of ["2026-13", "12/2026", 202612]) assert.throws(() => validarPedido({ ...PEDIDO, iniciarEm }, HOJE), /mês de início/);
});

test("uso do dia: só ADM; sem IA real devolve nulo", async () => {
  const t = montar();
  const url = "/adm/importacoes/uso-ia";
  assert.equal((await t.app.inject({ method: "GET", url })).statusCode, 401);
  assert.equal((await t.app.inject({ method: "GET", url, headers: t.func })).statusCode, 403);
  assert.deepEqual((await t.app.inject({ method: "GET", url, headers: t.adm })).json(), { uso: null });
});

for (const passo of ["marcar", "estrutura", "confirmar"]) {
  test(`falha em "${passo}": nada aparece na lista e repetir conclui o mesmo contrato, sem duplicar`, async () => {
    const t = montar();
    const antes = (await t.banco.listarContratos()).length;
    const enviar = () => t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: PEDIDO });
    t.falhas.add(passo);
    assert.equal((await enviar()).statusCode, 502);
    assert.equal((await t.banco.listarContratos()).length, antes, "sem contrato órfão visível");
    const ok = await enviar();
    assert.equal(ok.statusCode, 201);
    assert.equal((await enviar()).json().codigo, ok.json().codigo, "repetir depois de pronto não cria outro");
    assert.equal((await t.banco.listarContratos()).length, antes + 1);
  });
}

test("montagem usa a função transacional quando existe; sem ela, falha nas etapas desfaz os módulos criados", async () => {
  const modulos = [{ numero: 1, nome: "M1", descricao: "", etapas: [{ nome: "a", tipo: "interna" as const, prazo: "2027-01-15", recorrencia: "nenhuma" as const }] }];
  const pedidos: string[] = [];
  const repo = (rpc: () => Response) => criarRepositorioAcomp({ url: "http://x.invalid", chaveServico: "s" }, (async (url: string, init?: RequestInit) => {
    pedidos.push(`${init?.method} ${new URL(url).pathname.split("/rest/v1")[1]}`);
    if (url.includes("/rpc/")) return rpc();
    if (url.endsWith("/modulos")) return Response.json([{ id: "m1", numero: 1 }], { status: 201 });
    return new Response(null, { status: init?.method === "DELETE" ? 204 : 500 });
  }) as typeof fetch);

  await repo(() => new Response(null, { status: 204 })).criarEstrutura("c1", modulos);
  assert.deepEqual(pedidos.splice(0), ["POST /rpc/criar_estrutura"]);
  await assert.rejects(() => repo(() => Response.json({ code: "P0001", message: "ja_montado" }, { status: 400 })).criarEstrutura("c1", modulos), (e: { status?: number }) => e.status === 409);
  pedidos.splice(0);
  await assert.rejects(() => repo(() => Response.json({ code: "PGRST202" }, { status: 404 })).criarEstrutura("c1", modulos));
  assert.deepEqual(pedidos, ["POST /rpc/criar_estrutura", "POST /modulos", "POST /etapas", "DELETE /modulos"]);
});

test("conclusão pelo ADM com observação: grava texto aparado e autor; só espaços = sem observação; inválida 422 sem concluir", async () => {
  const t = montar();
  await t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: PEDIDO });
  const post = (id: string, payload: unknown) => t.app.inject({ method: "POST", url: `/adm/etapas/${id}/concluir`, headers: t.adm, payload: payload as object });
  assert.equal((await post("e1", { observacao: "x".repeat(1001) })).statusCode, 422);
  assert.equal((await post("e1", { observacao: 7 })).statusCode, 422);
  assert.equal(t.etapas[0]!.concluida, false, "recusa antes de concluir");
  assert.equal((await post("e1", { observacao: "  entregue por e-mail  " })).statusCode, 204);
  assert.match(t.observacoesAdm.get("e1") ?? "", /^entregue por e-mail\|/);
  assert.equal((await post("e2", { observacao: "   " })).statusCode, 204);
  assert.equal(t.observacoesAdm.has("e2"), false);
  assert.equal((await t.app.inject({ method: "POST", url: "/adm/etapas/e3/concluir", headers: t.func, payload: { observacao: "x" } })).statusCode, 403);
});

test("T-101 (D-142): importação sem fim da vigência funciona, grava fim vazio e não gera aviso nem etapas mensais inventadas", async () => {
  const { etapas: _mensais, vigenciaFim: _fim, ...base } = PEDIDO;
  // Validação: ausente, vazio e null são "sem fim"; nada é calculado no lugar.
  for (const v of [undefined, "", null]) {
    const p = validarPedido({ ...base, vigenciaFim: v }, HOJE);
    assert.equal(p.vigenciaFim, null);
    assert.deepEqual(etapasDoModelo(p), []);
  }
  // Se veio, tem de ser data válida e depois do início; etapa mensal sem fim é recusada (não há onde parar a repetição).
  assert.throws(() => validarPedido({ ...base, vigenciaFim: "31/05/2027" }, HOJE), /fim da vigência/);
  assert.throws(() => validarPedido({ ...base, vigenciaFim: "2026-01-01" }, HOJE), /antes do início/);
  assert.throws(() => validarPedido({ ...base, vigenciaFim: "", etapas: [{ nome: "A", dia: 5, tipo: "interna" }] }, HOJE), /informe o fim da vigência/i);
  // Rota: cria o contrato, o fim fica vazio no banco local e no espelho.
  const t = montar();
  const r = await t.app.inject({ method: "POST", url: "/adm/importacoes", headers: t.adm, payload: base });
  assert.equal(r.statusCode, 201);
  const c = await t.banco.buscarContrato(r.json().codigo);
  assert.equal(c?.vigenciaAte, undefined);
  assert.equal(t.marcados.length, 1);
  assert.equal(t.marcados[0]!.vigenciaFim, null);
  assert.equal(t.etapas.length, 0);
  // A IA pode propor um fim, mas ele só vira dado se o ADM o enviar: sem fim no pedido, nada é gravado.
  assert.equal(validarPedido({ ...base, vigenciaFim: "2027-05-31" }, HOJE).vigenciaFim, "2027-05-31");
});
