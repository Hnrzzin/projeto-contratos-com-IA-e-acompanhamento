import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { criarApp } from "./app.js";
import { criarBancoSqlite } from "./banco-sqlite.js";
import { criarBancoSimulado } from "./banco-simulado.js";

function pastaTemp() {
  const pasta = mkdtempSync(join(tmpdir(), "banco-sqlite-"));
  return { caminho: join(pasta, "teste.db"), limpar: () => rmSync(pasta, { recursive: true, force: true }) };
}

test("SQLite vazio recebe os mesmos dados fictícios do banco simulado", async () => {
  const b = criarBancoSqlite(":memory:");
  const semEspelho = (await b.listarContratos()).map(({ espelhoId, ...c }) => c);
  assert.deepEqual(semEspelho, await criarBancoSimulado().listarContratos());
  b.fechar();
});

test("criar, listar, buscar e avançar etapa", async () => {
  const b = criarBancoSqlite(":memory:");
  const novo = await b.criarContrato({
    titulo: "Contrato de teste",
    empresa: "Empresa Exemplo Ltda.",
    responsavel: "Funcionário Exemplo",
    etapa: "contexto",
    elaboracao: "Em andamento",
    clausulas: [{ numero: "01", titulo: "Objeto", texto: "Texto.", estado: "Pendente" }],
    mensagens: [{ papel: "usuario", autor: "Funcionário Exemplo", hora: "10:00", texto: "Oi", anexo: { arquivo: "a.pdf", tamanho: "1 KB" } }],
  });
  assert.equal(novo.codigo, "CTR-005");
  assert.equal((await b.listarContratos()).length, 5);
  assert.deepEqual(await b.buscarContrato("CTR-005"), novo);
  assert.equal(await b.buscarContrato("CTR-999"), undefined);
  assert.equal((await b.avancarEtapa("CTR-005")).etapa, "revisao");
  await assert.rejects(() => b.avancarEtapa("CTR-005"), /Aprove todas/);
  assert.equal((await b.aprovarClausula("CTR-005", "01")).clausulas[0].estado, "Aprovada");
  assert.equal((await b.avancarEtapa("CTR-005")).etapa, "formalizacao");
  const ms = await b.adicionarMensagens("CTR-005", [{ papel: "assistente", autor: "Assistente Novale", hora: "10:01", texto: "Ok" }]);
  assert.equal(ms.mensagens.length, 2);
  await assert.rejects(() => b.avancarEtapa("CTR-999"), /não encontrado/);
  b.fechar();
});

test("reiniciar o processo mantém os dados (reabrir o arquivo)", async () => {
  const t = pastaTemp();
  try {
    const a = criarBancoSqlite(t.caminho);
    const c = await a.criarContrato({ titulo: "Persistente", empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", clausulas: [{ numero: "01", titulo: "T", texto: "x", estado: "Pendente" }], mensagens: [] });
    await a.avancarEtapa(c.codigo);
    await a.rejeitarClausula(c.codigo, "01", "Motivo");
    await a.alterarClausula("CTR-001", "02", "Vigência de 24 meses.");
    a.fechar();

    const b = criarBancoSqlite(t.caminho);
    assert.equal((await b.listarContratos()).length, 5, "não repete os dados iniciais");
    const lido = await b.buscarContrato(c.codigo);
    assert.equal(lido?.etapa, "revisao");
    assert.equal(lido?.clausulas[0].estado, "Rejeitada");
    assert.equal(lido?.clausulas[0].motivo, "Motivo");
    const cl = (await b.buscarContrato("CTR-001"))?.clausulas[1];
    assert.equal(cl?.estado, "Alterada");
    assert.equal(cl?.texto, "Vigência de 24 meses.");
    assert.match(cl?.textoOriginal ?? "", /12 meses/);
    b.fechar();

    const bd = new DatabaseSync(t.caminho);
    assert.equal((bd.prepare("SELECT COUNT(*) AS n FROM migracoes_aplicadas").get() as { n: number }).n, 5, "cada migração aplicada uma vez (001 a 005)");
    bd.close();
  } finally {
    t.limpar();
  }
});

test("restrições do esquema recusam estado inválido", () => {
  const b = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  b.fechar();
  const t = pastaTemp();
  try {
    criarBancoSqlite(t.caminho, { semDadosIniciais: true }).fechar();
    const bd = new DatabaseSync(t.caminho);
    assert.throws(() => bd.exec("INSERT INTO contratos (codigo, numero, titulo, empresa, responsavel, etapa, elaboracao, criado_em, atualizado_em) VALUES ('X', 1, 't', 'e', 'r', 'invalida', 'Em andamento', 'a', 'b')"), /CHECK/);
    bd.close();
  } finally {
    t.limpar();
  }
});

test("API com SQLite: mesmas rotas e respostas; fluxo de revisão com rejeitar/alterar", async () => {
  const banco = criarBancoSqlite(":memory:");
  const a = criarApp(banco);
  const post = (url: string, payload?: object) => a.inject({ method: "POST", url, payload });
  assert.equal((await a.inject({ method: "GET", url: "/contratos" })).json().length, 4);
  const c = (await post("/elaboracoes", { mensagem: "Contrato de serviços" })).json();
  assert.equal(c.codigo, "CTR-005");
  assert.equal((await post(`/contratos/${c.codigo}/avancar-etapa`)).json().etapa, "revisao");
  assert.equal((await post(`/contratos/${c.codigo}/clausulas/01/rejeitar`, { motivo: "x" })).json().clausulas[0].estado, "Rejeitada");
  assert.equal((await post(`/contratos/${c.codigo}/clausulas/02/alterar`, { texto: "Novo texto." })).json().clausulas[1].estado, "Alterada");
  assert.equal((await post(`/contratos/${c.codigo}/avancar-etapa`)).statusCode, 409);
  for (const n of ["01", "02", "03"]) assert.equal((await post(`/contratos/${c.codigo}/clausulas/${n}/aprovar`)).statusCode, 200);
  assert.equal((await post(`/contratos/${c.codigo}/avancar-etapa`)).json().etapa, "formalizacao");
  assert.equal((await post("/contratos/CTR-003/avancar-etapa")).statusCode, 409);
  assert.equal((await a.inject({ method: "GET", url: "/contratos/CTR-999" })).statusCode, 404);
  banco.fechar();
});

test("testes não criam arquivo de banco: roda isolado em pasta temporária", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "sem-banco-"));
  const antes = process.cwd();
  process.chdir(pasta);
  try {
    // Usos que não passam caminho de arquivo: banco simulado e SQLite em memória.
    const app = criarApp();
    assert.equal((await app.inject({ method: "GET", url: "/contratos" })).statusCode, 200);
    const b = criarBancoSqlite(":memory:");
    await b.listarContratos();
    b.fechar();
    assert.deepEqual(readdirSync(pasta), []);
  } finally {
    process.chdir(antes);
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("sqlite: banco esvaziado com a marca não recria os contratos de demonstração", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { DatabaseSync } = await import("node:sqlite");
  const caminho = join(mkdtempSync(join(tmpdir(), "esvaziar-")), "t.db");
  const a = criarBancoSqlite(caminho);
  assert.ok((await a.listarContratos()).length > 0);
  a.fechar();
  const d = new DatabaseSync(caminho);
  d.exec("DELETE FROM mensagens; DELETE FROM clausulas; DELETE FROM contratos; INSERT INTO migracoes_aplicadas (versao, aplicada_em) VALUES ('sem-dados-demonstracao', 'teste')");
  d.close();
  const b = criarBancoSqlite(caminho);
  assert.equal((await b.listarContratos()).length, 0);
  b.fechar();
});

test("arquivo em disco usa WAL e espera por trava; o banco e o contador de IA escrevem no mesmo arquivo sem 'locked'", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { DatabaseSync } = await import("node:sqlite");
  const { criarContadorSqlite } = await import("./ia/contador-sqlite.js");
  const pasta = mkdtempSync(join(tmpdir(), "wal-"));
  const arq = join(pasta, "t.db");
  const banco = criarBancoSqlite(arq);
  const contador = criarContadorSqlite(arq);
  try {
    const v = new DatabaseSync(arq);
    assert.equal((v.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode, "wal");
    v.close();
    for (let i = 0; i < 50; i++) {
      contador.somar("2026-12-21");
      await banco.criarContrato({ titulo: `T${i}`, empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", clausulas: [], mensagens: [] });
    }
    assert.equal(contador.usados("2026-12-21"), 50);
    assert.equal((await banco.listarContratos()).length >= 50, true);
  } finally {
    contador.fechar();
    banco.fechar();
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("trilha da elaboração: quem/o quê/quando por ação, na ordem; evento de contrato inexistente é recusado; texto da cláusula fora da trilha", async () => {
  const db = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(db);
  const c = await db.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "revisao", elaboracao: "Em revisão", clausulas: [{ numero: "01", titulo: "Objeto", texto: "TEXTO-SECRETO-DA-CLAUSULA", estado: "Pendente" }], mensagens: [] });
  const base = `/contratos/${c.codigo}`;
  assert.equal((await app.inject({ method: "POST", url: `${base}/clausulas/01/alterar`, payload: { texto: "Novo TEXTO-SECRETO" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: `${base}/clausulas/01/aprovar` })).statusCode, 200);
  const ev = (await app.inject({ method: "GET", url: `${base}/eventos` })).json() as { acao: string; autor: string; quando: string; detalhe?: string }[];
  assert.deepEqual(ev.map((e) => e.acao), ["alterou_clausula", "aprovou_clausula"]);
  assert.ok(ev.every((e) => e.autor === "sem login (uso local)" && !Number.isNaN(Date.parse(e.quando))));
  assert.ok(!JSON.stringify(ev).includes("SECRETO"));
  await assert.rejects(async () => (db as unknown as { registrarEvento: (a: string, b: string, c: string) => Promise<void> }).registrarEvento("CTR-999", "x", "y"), /FOREIGN KEY|constraint/i);
  assert.equal((await app.inject({ method: "GET", url: "/contratos/CTR-999/eventos" })).statusCode, 404);
});

test("trilha da elaboração é só inclusão: UPDATE e DELETE direto no arquivo são abortados", async () => {
  const t = pastaTemp();
  const b = criarBancoSqlite(t.caminho, { semDadosIniciais: true });
  const raw = new DatabaseSync(t.caminho);
  try {
    const c = await b.criarContrato({ titulo: "T", empresa: "E", responsavel: "R", etapa: "contexto", elaboracao: "Em andamento", clausulas: [], mensagens: [] });
    await b.registrarEvento(c.codigo, "ana@exemplo", "arquivou");
    assert.throws(() => raw.exec("UPDATE eventos_contrato SET autor = 'outro'"), /só aceita inclusão/);
    assert.throws(() => raw.exec("DELETE FROM eventos_contrato"), /só aceita inclusão/);
    assert.equal((await b.listarEventos(c.codigo))[0]?.autor, "ana@exemplo");
  } finally {
    raw.close();
    b.fechar();
    t.limpar();
  }
});
