import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import { hashToken, mascararUrl } from "./rotas-empresa.js";
import type { Armazenamento, DocumentoVigente, LinkEmpresa, RepositorioLinks } from "./tipos-empresa.js";

const CONTRATO = "11111111-1111-4111-8111-111111111111";
const EMPRESA = "22222222-2222-4222-8222-222222222222";
const PDF = Buffer.from("%PDF-1.4\n% arquivo ficticio de teste\n%%EOF\n", "latin1");

// Dados 100% fictícios; nenhuma rede.
function montar(opcoes: { falhaArmazenamento?: boolean; falhaEvento?: string; arquivado?: { sim: boolean } } = {}) {
  let agora = 1_800_000_000_000;
  const avancar = (ms: number) => (agora += ms);
  const links: Array<LinkEmpresa & { hash: string }> = [];
  const eventos: Array<{ linkId: string; evento: string; ip: string | null }> = [];
  const versoes: Array<{ versao: number; caminho: string; hash: string; nome: string }> = [];
  const arquivos = new Map<string, Buffer>();
  let seq = 0;
  const doc: DocumentoVigente = { nome: "Contrato ficticio.pdf", versao: 2, caminhoStorage: "c/contrato-v2.pdf" };

  const repositorio: RepositorioLinks = {
    async buscarPorHash(h) {
      const l = links.find((x) => x.hash === h);
      return l ? { ...l } : null;
    },
    async contratoEmpresa(id) {
      return id === CONTRATO && !opcoes.arquivado?.sim ? { empresaId: EMPRESA } : null;
    },
    async revogarAtivosDoContrato(id) {
      for (const l of links) if (l.contratoId === id && !l.revogadoEm && !l.desativadoEm) l.revogadoEm = new Date(agora).toISOString();
    },
    async criar(contratoId, empresaId, hash, expiraEm) {
      const l = { id: `l${++seq}`, contratoId, empresaId, expiraEm, revogadoEm: null, desativadoEm: null, hash };
      links.push(l);
      return l;
    },
    async revogar(id) {
      const l = links.find((x) => x.id === id && !x.revogadoEm);
      if (!l) return false;
      l.revogadoEm = new Date(agora).toISOString();
      return true;
    },
    async reivindicar(id) {
      const l = links.find((x) => x.id === id)!;
      if (l.desativadoEm || l.revogadoEm || new Date(l.expiraEm).getTime() <= agora) return false;
      l.desativadoEm = new Date(agora).toISOString();
      return true;
    },
    async liberar(id) {
      links.find((x) => x.id === id)!.desativadoEm = null;
    },
    async registrarEvento(linkId, evento, ip) {
      if (evento === opcoes.falhaEvento) throw new Error("falha simulada");
      eventos.push({ linkId, evento, ip });
    },
    async documentoVigente() {
      return doc;
    },
    async registrarVersaoAssinada(_c, caminho, hash, nome) {
      const versao = versoes.length + 1;
      versoes.push({ versao, caminho, hash, nome });
      return versao;
    },
  };
  const armazenamento: Armazenamento = {
    async linkTemporario(caminho, segundos) {
      return `https://storage.exemplo.invalid/assinado/${caminho}?exp=${segundos}`;
    },
    async enviar(caminho, conteudo) {
      if (opcoes.falhaArmazenamento) throw new Error("falha simulada");
      arquivos.set(caminho, conteudo);
    },
    async remover(caminho) {
      arquivos.delete(caminho);
    },
  };

  // Autenticação falsa: tok-adm é o ADM; tok-func é um funcionário.
  const gateway = {
    async usuarioDoToken(t: string) {
      return t === "tok-adm" ? { id: "u-adm", email: "adm@teste.invalid" } : t === "tok-func" ? { id: "u-func", email: "f@teste.invalid" } : null;
    },
  } as unknown as GatewayAuth;
  const cadastro = {
    async perfilPorId(id: string) {
      return id === "u-adm" ? { papel: "adm", ativo: true } : id === "u-func" ? { papel: "funcionario", ativo: true } : null;
    },
    async funcionarioPorEmail() {
      return { id: "f1", ativo: true, perfilId: "u-func" };
    },
  } as unknown as CadastroAcesso;

  const app = criarApp(criarBancoSimulado(), false, { gateway, cadastro }, { repositorio, armazenamento, agora: () => agora });
  const adm = { authorization: "Bearer tok-adm" };
  const gerar = async (corpo: object = { contratoId: CONTRATO }) => {
    const r = await app.inject({ method: "POST", url: "/adm/links", headers: adm, payload: corpo });
    return { r, token: r.statusCode === 201 ? (r.json().caminho as string).replace("/empresa/", "") : "", id: r.json().id as string };
  };
  const enviarPdf = (token: string, corpo: Buffer = PDF, tipo = "application/pdf") =>
    app.inject({ method: "POST", url: `/empresa/${token}/assinado`, headers: { "content-type": tipo, "x-nome-arquivo": "assinado ficticio.pdf" }, payload: corpo });
  return { app, avancar, links, eventos, versoes, arquivos, gerar, enviarPdf, adm };
}

test("ADM gera link: token de 256 bits na resposta e só o hash guardado", async () => {
  const { gerar, links } = montar();
  const { r, token } = await gerar();
  assert.equal(r.statusCode, 201);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(links.length, 1);
  assert.equal(links[0]!.hash, createHash("sha256").update(token).digest("hex"));
  assert.ok(!JSON.stringify(links).includes(token), "o token não pode estar guardado");
  assert.equal(Buffer.from(token, "base64url").length, 32);
});

test("gerar e revogar exigem ADM: sem login 401, funcionário 403, validade inválida 422", async () => {
  const { app, adm } = montar();
  const sem = await app.inject({ method: "POST", url: "/adm/links", payload: { contratoId: CONTRATO } });
  assert.equal(sem.statusCode, 401);
  const func = await app.inject({ method: "POST", url: "/adm/links", headers: { authorization: "Bearer tok-func" }, payload: { contratoId: CONTRATO } });
  assert.equal(func.statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/adm/links/qualquer/revogar", headers: { authorization: "Bearer tok-func" } })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/adm/links", headers: adm, payload: { contratoId: CONTRATO, validadeDias: 400 } })).statusCode, 422);
  assert.equal((await app.inject({ method: "POST", url: "/adm/links", headers: adm, payload: { contratoId: "nao-e-uuid" } })).statusCode, 422);
  assert.equal((await app.inject({ method: "POST", url: "/adm/links", headers: adm, payload: { contratoId: "33333333-3333-4333-8333-333333333333" } })).statusCode, 404);
});

test("empresa acessa com token válido, sem indexação nem cache, e o acesso fica registrado com IP", async () => {
  const { app, gerar, eventos } = montar();
  const { token } = await gerar();
  const r = await app.inject({ method: "GET", url: `/empresa/${token}` });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json().documento, { nome: "Contrato ficticio.pdf", versao: 2 });
  assert.match(String(r.headers["x-robots-tag"]), /noindex/);
  assert.equal(r.headers["cache-control"], "no-store");
  assert.equal(r.headers["referrer-policy"], "no-referrer");
  assert.deepEqual(eventos.map((e) => e.evento), ["acesso"]);
  assert.ok(eventos[0]!.ip, "o IP deve ser registrado");
  assert.ok(!JSON.stringify(eventos).includes(token));
});

test("token inválido: formato errado e desconhecido dão 404", async () => {
  const { app } = montar();
  assert.equal((await app.inject({ method: "GET", url: "/empresa/curto" })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${"A".repeat(43)}` })).statusCode, 404);
});

test("token expirado dá 410 e a tentativa é registrada", async () => {
  const { app, gerar, avancar, eventos } = montar();
  const { token } = await gerar({ contratoId: CONTRATO, validadeDias: 1 });
  avancar(25 * 3_600_000);
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${token}` })).statusCode, 410);
  assert.deepEqual(eventos.map((e) => e.evento), ["acesso_recusado"]);
});

test("revogar por id válido; novo link revoga o anterior", async () => {
  const { app, gerar, links, adm } = montar();
  const a = await gerar();
  links[0]!.id = "44444444-4444-4444-8444-444444444444";
  assert.equal((await app.inject({ method: "POST", url: `/adm/links/${links[0]!.id}/revogar`, headers: adm })).statusCode, 204);
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${a.token}` })).statusCode, 410);
  const b = await gerar();
  const c = await gerar();
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${b.token}` })).statusCode, 410, "o link anterior é revogado ao gerar outro");
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${c.token}` })).statusCode, 200);
});

test("download devolve link temporário e registra o evento", async () => {
  const { app, gerar, eventos } = montar();
  const { token } = await gerar();
  const r = await app.inject({ method: "GET", url: `/empresa/${token}/documento` });
  assert.equal(r.statusCode, 200);
  assert.match(r.json().url, /^https:\/\/storage\.exemplo\.invalid\//);
  assert.equal(r.json().validoPorSegundos, 300);
  assert.deepEqual(eventos.map((e) => e.evento), ["download"]);
});

test("upload aceito: grava versão com hash, desativa o link e impede reutilização", async () => {
  const { app, gerar, enviarPdf, links, versoes, arquivos, eventos } = montar();
  const { token } = await gerar();
  const r = await enviarPdf(token);
  assert.equal(r.statusCode, 201);
  assert.equal(versoes.length, 1);
  assert.equal(versoes[0]!.hash, createHash("sha256").update(PDF).digest("hex"));
  assert.equal(arquivos.get(versoes[0]!.caminho)?.length, PDF.length);
  assert.ok(links[0]!.desativadoEm, "o link é desativado ao receber o assinado");
  assert.ok(eventos.some((e) => e.evento === "assinado_recebido" && e.ip));
  assert.equal((await app.inject({ method: "GET", url: `/empresa/${token}` })).statusCode, 410);
  assert.equal((await enviarPdf(token)).statusCode, 410, "um upload por link");
  assert.equal(versoes.length, 1);
});

test("upload rejeitado: não é PDF, vazio ou tipo errado; o link continua ativo", async () => {
  const { app, gerar, enviarPdf, versoes, links } = montar();
  const { token } = await gerar();
  assert.equal((await enviarPdf(token, Buffer.from("isto nao e um pdf"))).statusCode, 422);
  assert.equal((await enviarPdf(token, Buffer.alloc(0))).statusCode, 422);
  assert.equal((await enviarPdf(token, PDF, "text/plain")).statusCode, 415);
  assert.equal((await app.inject({ method: "POST", url: `/empresa/${token}/assinado`, payload: { a: 1 } })).statusCode, 415);
  assert.equal(versoes.length, 0);
  assert.equal(links[0]!.desativadoEm, null);
  assert.equal((await enviarPdf(token)).statusCode, 201);
});

test("upload acima do limite (20 MB) dá 413", async () => {
  const { gerar, enviarPdf, versoes } = montar();
  const { token } = await gerar();
  const grande = Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024)]);
  assert.equal((await enviarPdf(token, grande)).statusCode, 413);
  assert.equal(versoes.length, 0);
});

test("envios simultâneos: só um é aceito", async () => {
  const { gerar, enviarPdf, versoes } = montar();
  const { token } = await gerar();
  const rs = await Promise.all([enviarPdf(token), enviarPdf(token), enviarPdf(token)]);
  assert.deepEqual(rs.map((r) => r.statusCode).sort(), [201, 410, 410]);
  assert.equal(versoes.length, 1);
});

test("falha no armazenamento: 502 e o link é liberado para nova tentativa", async () => {
  const { gerar, enviarPdf, links, versoes } = montar({ falhaArmazenamento: true });
  const { token } = await gerar();
  assert.equal((await enviarPdf(token)).statusCode, 502);
  assert.equal(links[0]!.desativadoEm, null);
  assert.equal(versoes.length, 0);
});

test("token mascarado em URLs de log", () => {
  const t = "A".repeat(43);
  assert.equal(mascararUrl(`/empresa/${t}/assinado?x=1`), "/empresa/***/assinado?x=1");
  assert.equal(mascararUrl(`/empresa/${t}`), "/empresa/***");
  assert.equal(mascararUrl("/auth/eu"), "/auth/eu");
  assert.equal(hashToken("x").length, 64);
});

test("falha ao anotar o evento não apaga o arquivo recebido nem libera o link", async () => {
  const { gerar, enviarPdf, links, versoes, arquivos } = montar({ falhaEvento: "assinado_recebido" });
  const { token } = await gerar();
  assert.equal((await enviarPdf(token)).statusCode, 201);
  assert.equal(versoes.length, 1);
  assert.equal(arquivos.has(versoes[0]!.caminho), true);
  assert.notEqual(links[0]!.desativadoEm, null);
});

test("contrato arquivado: o link ainda válido dá 410 no acesso, no download e no envio", async () => {
  const arquivado = { sim: false };
  const t = montar({ arquivado });
  const { token } = await t.gerar();
  arquivado.sim = true;
  assert.equal((await t.app.inject({ url: `/empresa/${token}` })).statusCode, 410);
  assert.equal((await t.app.inject({ url: `/empresa/${token}/documento` })).statusCode, 410);
  assert.equal((await t.enviarPdf(token)).statusCode, 410);
  assert.equal(t.arquivos.size, 0);
});
