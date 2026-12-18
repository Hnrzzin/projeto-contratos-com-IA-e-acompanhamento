import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { criarRepositorioAcomp } from "../acompanhamento/supabase-acomp.js";
import { criarRepositorioGestao } from "../gestao/supabase-gestao.js";
import { criarApp } from "../app.js";
import { criarProvedorSimulado, criarServicoDados } from "../ia/servico.js";
import { ErroDominio } from "../tipos.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import type { Armazenamento, LinkEmpresa, RepositorioLinks } from "../empresa/tipos-empresa.js";
import type { DadosEnvio, RepositorioEnvio } from "./tipos-envio.js";
import type { ServicoDados } from "../ia/servico.js";

const PDF = Buffer.from("%PDF-1.4\n% fixture ficticia\n%%EOF\n", "latin1");
const CID = "11111111-1111-4111-8111-111111111111";

// Um só "banco" em memória para os dois repositórios, para o fluxo ADM → empresa → ADM passar pelas rotas reais.
function montar(opcoes: { falhaArmazenamento?: boolean; servico?: ServicoDados } = {}) {
  let agora = 1_800_000_000_000;
  const espelhos = new Map<string, { contratoId: string; empresaId: string }>();
  let criacoes = 0;
  const pdfs: Array<{ versao: number; caminho: string; nome: string; hash: string }> = [];
  const assinados: Array<{ versao: number; caminho: string; nome: string; hash: string }> = [];
  const links: Array<LinkEmpresa & { hash: string }> = [];
  const arquivos = new Map<string, Buffer>();
  const PERFIL = { id: "22222222-2222-4222-8222-222222222222", nome: "Novale Filial Teste Ltda.", cnpj: "11.111.111/0001-11", endereco: "Rua Fictícia, 1", representante: "Rita Teste" };
  let perfilDoContrato: string | null = null;
  const arquivados: string[] = [];
  let seq = 0;

  const envio: RepositorioEnvio = {
    async arquivarEspelho(id) { arquivados.push(id); },
    async perfilNovale() { return perfilDoContrato === PERFIL.id ? PERFIL : null; },
    async definirPerfilNovale(_c, id) { if (id !== null && id !== PERFIL.id) return "perfil_invalido"; perfilDoContrato = id; return "ok"; },
    async espelhoDoCodigo(c) { return espelhos.get(c) ?? null; },
    async garantirEspelho(c) {
      if (!espelhos.has(c)) { criacoes++; espelhos.set(c, { contratoId: CID, empresaId: "e1" }); }
      return espelhos.get(c)!;
    },
    async marcarImportado() { /* não usado aqui */ },
    async dados(): Promise<DadosEnvio> {
      const p = pdfs.at(-1), a = assinados.at(-1), l = links.at(-1);
      return {
        pdf: p ? { nome: p.nome, versao: p.versao, em: new Date(agora).toISOString() } : null,
        link: l ? { id: l.id, expiraEm: l.expiraEm, revogadoEm: l.revogadoEm, desativadoEm: l.desativadoEm } : null,
        assinado: a ? { nome: a.nome, versao: a.versao, em: new Date(agora).toISOString(), hash: a.hash } : null,
      };
    },
    async proximoCaminhoPdf() { const v = pdfs.length + 1; return { versao: v, caminho: `${CID}/contrato/v${v}.pdf` }; },
    async registrarVersaoPdf(_c, versao, caminho, hash, nome) { pdfs.push({ versao, caminho, nome, hash }); },
    async caminhoAssinado() { const a = assinados.at(-1); return a ? { caminho: a.caminho, nome: a.nome } : null; },
  };
  const repoLinks: RepositorioLinks = {
    async buscarPorHash(h) { const l = links.find((x) => x.hash === h); return l ? { ...l } : null; },
    async contratoEmpresa() { return { empresaId: "e1" }; },
    async revogarAtivosDoContrato() { for (const l of links) if (!l.revogadoEm && !l.desativadoEm) l.revogadoEm = new Date(agora).toISOString(); },
    async criar(contratoId, empresaId, hash, expiraEm) { const l = { id: `l${++seq}`, contratoId, empresaId, expiraEm, revogadoEm: null, desativadoEm: null, hash }; links.push(l); return l; },
    async revogar(id) { const l = links.find((x) => x.id === id && !x.revogadoEm); if (!l) return false; l.revogadoEm = new Date(agora).toISOString(); return true; },
    async reivindicar(id) { const l = links.find((x) => x.id === id)!; if (l.desativadoEm || l.revogadoEm || new Date(l.expiraEm).getTime() <= agora) return false; l.desativadoEm = new Date(agora).toISOString(); return true; },
    async liberar(id) { links.find((x) => x.id === id)!.desativadoEm = null; },
    async registrarEvento() {},
    async documentoVigente() { const p = pdfs.at(-1); return p ? { nome: p.nome, versao: p.versao, caminhoStorage: p.caminho } : null; },
    async proximoCaminhoAssinado() { const v = assinados.length + 1; return { versao: v, caminho: `${CID}/assinado/v${v}.pdf` }; },
    async registrarVersaoAssinada(_c, versao, caminho, hash, nome) { assinados.push({ versao, caminho, nome, hash }); },
  };
  const armazenamento: Armazenamento = {
    async linkTemporario(c, s) { return `https://storage.exemplo.invalid/${c}?exp=${s}`; },
    async enviar(c, b) { if (opcoes.falhaArmazenamento) throw new Error("falha simulada"); arquivos.set(c, b); },
    async remover(c) { arquivos.delete(c); },
  };
  const gateway = { async usuarioDoToken(t: string) { return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-f", email: "f@teste.invalid" } : null; } } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) { return id === "u-adm" ? { papel: "adm", ativo: true } : { papel: "funcionario", ativo: true }; },
    async funcionarioPorEmail() { return { id: "f1", ativo: true, perfilId: "u-f" }; },
  } as unknown as CadastroAcesso;
  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, { repositorio: repoLinks, armazenamento, agora: () => agora }, undefined, { repositorio: envio, agora: () => agora }, undefined, opcoes.servico);
  const h = { authorization: "Bearer tok-adm" };
  const pdf = (codigo: string, corpo = PDF, tipo = "application/pdf", cab = h) =>
    app.inject({ method: "PUT", url: `/adm/contratos/${codigo}/pdf`, headers: { ...cab, "content-type": tipo, "x-nome-arquivo": encodeURIComponent("Contrato açaí.pdf") }, payload: corpo });
  const link = (codigo: string, corpo: object = {}) => app.inject({ method: "POST", url: `/adm/contratos/${codigo}/link`, headers: h, payload: corpo });
  const estado = (codigo: string, cab = h) => app.inject({ method: "GET", url: `/adm/contratos/${codigo}/envio`, headers: cab });
  return { app, h, arquivados, PERFIL, pdf, link, estado, espelhos, pdfs, assinados, links, arquivos, criacoes: () => criacoes, avancar: (ms: number) => (agora += ms) };
}

test("sem login 401 e funcionário 403 em todas as rotas de envio", async () => {
  const { app, pdf } = montar();
  const f = { authorization: "Bearer tok-func" };
  for (const [m, u] of [["GET", "/adm/contratos/CTR-002/envio"], ["POST", "/adm/contratos/CTR-002/link"], ["GET", "/adm/contratos/CTR-002/assinado"]] as const) {
    assert.equal((await app.inject({ method: m, url: u })).statusCode, 401, u);
    assert.equal((await app.inject({ method: m, url: u, headers: f })).statusCode, 403, u);
  }
  assert.equal((await pdf("CTR-002", PDF, "application/pdf", {} as never)).statusCode, 401);
  assert.equal((await pdf("CTR-002", PDF, "application/pdf", f)).statusCode, 403);
});

test("estado inicial: contrato aprovado sem espelho; não aprovado não pode enviar", async () => {
  const { estado, espelhos } = montar();
  assert.deepEqual((await estado("CTR-002")).json(), { podeEnviar: true, pdf: null, link: null, assinado: null });
  assert.equal((await estado("CTR-001")).json().podeEnviar, false);
  assert.equal((await estado("CTR-999")).statusCode, 404);
  assert.equal(espelhos.size, 0, "consultar não cria nada");
});

test("só contrato aprovado internamente recebe PDF ou link (409)", async () => {
  const { pdf, link } = montar();
  assert.equal((await pdf("CTR-001")).statusCode, 409);
  assert.equal((await link("CTR-001")).statusCode, 409);
  assert.equal((await pdf("CTR-999")).statusCode, 404);
});

test("PDF inválido 422, tipo errado 415; nenhum é guardado", async () => {
  const { pdf, pdfs, espelhos } = montar();
  assert.equal((await pdf("CTR-002", Buffer.from("nao e pdf"))).statusCode, 422);
  assert.equal((await pdf("CTR-002", Buffer.alloc(0))).statusCode, 422);
  assert.equal((await pdf("CTR-002", PDF, "text/plain")).statusCode, 415);
  assert.equal(pdfs.length, 0);
  assert.equal(espelhos.size, 0);
});

test("link sem PDF anexado dá 409; validade inválida 422", async () => {
  const { link, pdf } = montar();
  assert.equal((await link("CTR-002")).statusCode, 409);
  await pdf("CTR-002");
  assert.equal((await link("CTR-002", { validadeDias: 400 })).statusCode, 422);
});

test("fluxo completo: PDF → link → empresa baixa e envia → ADM vê e baixa o assinado", async () => {
  const { app, pdf, link, estado, h, criacoes, pdfs, links, assinados } = montar();
  const a = await pdf("CTR-002");
  assert.equal(a.statusCode, 201);
  assert.equal(a.json().versao, 1);
  assert.equal(pdfs[0]!.nome, "Contrato açaí.pdf");
  assert.equal((await pdf("CTR-002")).json().versao, 2, "nova versão do PDF");
  assert.equal(criacoes(), 1, "o espelho é criado uma só vez");

  const l = await link("CTR-002");
  assert.equal(l.statusCode, 201);
  const token = (l.json().caminho as string).replace("/empresa/", "");
  assert.ok(!JSON.stringify(links).includes(token), "só o hash fica guardado");
  const e1 = (await estado("CTR-002")).json();
  assert.equal(e1.link.estado, "ativo");
  assert.equal(e1.pdf.versao, 2);
  assert.equal(e1.assinado, null);

  assert.equal((await app.inject({ method: "GET", url: `/empresa/${token}` })).json().documento.versao, 2);
  assert.match((await app.inject({ method: "GET", url: `/empresa/${token}/documento` })).json().url, /contrato\/v2\.pdf/);
  const up = await app.inject({ method: "POST", url: `/empresa/${token}/assinado`, headers: { "content-type": "application/pdf", "x-nome-arquivo": "assinado.pdf" }, payload: PDF });
  assert.equal(up.statusCode, 201);
  assert.equal(assinados.length, 1);

  const e2 = (await estado("CTR-002")).json();
  assert.equal(e2.link.estado, "usado");
  assert.equal(e2.assinado.nome, "assinado.pdf");
  const dl = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/assinado", headers: h });
  assert.equal(dl.statusCode, 200);
  assert.match(dl.json().url, /assinado\/v1\.pdf/);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-004/assinado", headers: h })).statusCode, 404);
});

test("estados do link: revogado por novo link e vencido pelo tempo", async () => {
  const { pdf, link, estado, avancar } = montar();
  await pdf("CTR-002");
  await link("CTR-002");
  await link("CTR-002", { validadeDias: 1 });
  assert.equal((await estado("CTR-002")).json().link.estado, "ativo");
  avancar(2 * 86_400_000);
  assert.equal((await estado("CTR-002")).json().link.estado, "vencido");
});

test("falha no armazenamento: 502 e nada registrado", async () => {
  const { pdf, pdfs } = montar({ falhaArmazenamento: true });
  assert.equal((await pdf("CTR-002")).statusCode, 502);
  assert.equal(pdfs.length, 0);
});

test("PDF gerado pelo sistema: só ADM, só contrato aprovado, e o arquivo é um PDF válido", async () => {
  const { app, h } = montar();
  const f = { authorization: "Bearer tok-func" };
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/pdf-gerado" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/pdf-gerado", headers: f })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-001/pdf-gerado", headers: h })).statusCode, 409);
  const r = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/pdf-gerado", headers: h });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers["content-type"], "application/pdf");
  const corpo = r.rawPayload;
  assert.equal(corpo.subarray(0, 5).toString(), "%PDF-");
  assert.match(corpo.subarray(-8).toString(), /%%EOF/);
});

test("IA simulada: a mensagem vira PDF; mensagem vazia dá 422; sem login 401", async () => {
  const { app, h } = montar();
  const url = "/adm/pdf-simulado";
  assert.equal((await app.inject({ method: "POST", url, payload: { mensagem: "x" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url, headers: h, payload: { mensagem: "  " } })).statusCode, 422);
  const r = await app.inject({ method: "POST", url, headers: h, payload: { mensagem: "Contratante: Empresa Teste Ltda. 6 módulos, R$ 120.000,00. Representante: Ana Teste" } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.rawPayload.subarray(0, 5).toString(), "%PDF-");
});

test("resumo do contrato: só ADM e aprovado; traz valor, módulos, cláusulas e campos em branco", async () => {
  const { app, h } = montar();
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo", headers: { authorization: "Bearer tok-func" } })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-001/resumo", headers: h })).statusCode, 409);
  const r = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo", headers: h })).json();
  assert.equal(r.codigo, "CTR-002");
  assert.match(r.valorTotal, /R\$/);
  assert.equal(r.clausulas.length, 3);
  assert.ok(r.modulos.length >= 1 && r.pagamentos.length >= 1);
  assert.ok(r.camposEmBranco.includes("Contratante: CNPJ"));
});

test("a IA real alimenta a prévia e o resumo; falha da IA vira 502 sem derrubar nada", async () => {
  let falhar = false;
  const servico: ServicoDados = {
    async dadosDoContrato(c) {
      if (falhar) throw new ErroDominio("A IA não conseguiu preparar os dados do contrato. Tente novamente em instantes.", 502);
      const { dados } = await criarServicoDados(criarProvedorSimulado()).dadosDoContrato(c);
      return { dados: { ...dados, valorTotal: "R$ 7.777,00" }, fonte: "anthropic" };
    },
  };
  const { app, h } = montar({ servico });
  const r = (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo", headers: h })).json();
  assert.equal(r.fonte, "anthropic");
  assert.equal(r.valorTotal, "R$ 7.777,00");
  assert.equal((await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/pdf-gerado", headers: h })).statusCode, 200);
  falhar = true;
  const e = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo", headers: h });
  assert.equal(e.statusCode, 502);
  assert.doesNotMatch(e.body, /anthropic|HTTP|chave/i);
});

test("perfil da Novale por contrato: só ADM, só aprovado, e vira a CONTRATADA no resumo e no PDF", async () => {
  const { app, h, PERFIL, espelhos } = montar();
  const url = "/adm/contratos/CTR-002/perfil-novale";
  const por = (perfilId: unknown, codigo = "CTR-002") => app.inject({ method: "PUT", url: `/adm/contratos/${codigo}/perfil-novale`, headers: h, payload: { perfilId } });
  const resumo = async () => (await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/resumo", headers: h })).json();

  assert.equal((await app.inject({ method: "GET", url })).statusCode, 401);
  assert.equal((await app.inject({ method: "PUT", url, headers: { authorization: "Bearer tok-func" }, payload: { perfilId: PERFIL.id } })).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "GET", url, headers: h })).json(), { perfilId: null });
  assert.equal(espelhos.size, 0, "consultar não cria nada");
  assert.equal((await por(PERFIL.id, "CTR-001")).statusCode, 409);
  assert.equal((await por("nao-e-id")).statusCode, 422);
  assert.equal((await por("33333333-3333-4333-8333-333333333333")).statusCode, 422);

  assert.equal((await por(PERFIL.id)).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url, headers: h })).json(), { perfilId: PERFIL.id });
  assert.deepEqual((await resumo()).contratada, { razaoSocial: PERFIL.nome, cnpj: PERFIL.cnpj, endereco: PERFIL.endereco, representante: PERFIL.representante });
  const pdf = await app.inject({ method: "GET", url: "/adm/contratos/CTR-002/pdf-gerado", headers: h });
  const paginas = [...pdf.rawPayload.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1")).join("");
  assert.ok(paginas.includes(PERFIL.cnpj), "o CNPJ do perfil sai no PDF");

  assert.equal((await por(null)).statusCode, 200);
  assert.notEqual((await resumo()).contratada.razaoSocial, PERFIL.nome);
});

test("arquivar: só o ADM, e desativa o contrato espelhado (tira etapas e avisos)", async () => {
  const { app, h, pdf, arquivados } = montar();
  const url = "/contratos/CTR-002/arquivar";
  await pdf("CTR-002");
  assert.equal((await app.inject({ method: "POST", url })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url, headers: { authorization: "Bearer tok-func" } })).statusCode, 403);
  assert.deepEqual(arquivados, []);
  assert.equal((await app.inject({ method: "POST", url, headers: h })).statusCode, 200);
  assert.deepEqual(arquivados, [CID]);
  assert.equal((await app.inject({ method: "POST", url, headers: h })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/contratos/CTR-001/arquivar", headers: h })).statusCode, 200, "sem espelho também arquiva");
});

test("listas de etapas ignoram contrato arquivado", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(decodeURIComponent(u)); return new Response("[]"); }) as typeof fetch;
  const cfg = { url: "http://x.invalid", chavePublica: "p", chaveServico: "s" };
  const gestao = criarRepositorioGestao(cfg, f);
  await criarRepositorioAcomp(cfg, f).abertas();
  await gestao.etapasDoFuncionario("f1");
  await gestao.acompanhamento();
  await gestao.modulos();
  assert.equal(urls.length, 5);
  for (const u of urls) assert.match(u, /contratos!inner\([^)]*\).*contratos\.ativo=eq\.true/, u);
});
