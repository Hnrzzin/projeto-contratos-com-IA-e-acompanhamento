import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSimulado } from "../banco-simulado.js";
import type { CadastroAcesso, GatewayAuth } from "../auth/tipos-auth.js";
import { conferir } from "./conferir.js";
import type { FontesConferencia } from "./supabase-conferencia.js";

const local = (codigo: string, etapa: "contexto" | "formalizacao" | "gestao", extra: object = {}) => ({ codigo, etapa, elaboracao: "Em andamento" as const, ...extra });

test("conferência: aponta contrato sem espelho, espelho sem contrato, versão sem arquivo, arquivo sem vínculo e hash divergente; o que está certo não aparece", async () => {
  const r = await conferir({
    locais: [local("CTR-001", "contexto"), local("CTR-002", "formalizacao", { espelhoId: "p1" }), local("CTR-003", "gestao"), local("CTR-004", "gestao", { origem: "importado" }), local("CTR-005", "gestao", { elaboracao: "Arquivada" })],
    espelhos: [{ id: "p1", origemCodigo: "CTR-002", ativo: true }, { id: "p4", origemCodigo: "CTR-004", ativo: true }, { id: "p9", origemCodigo: "CTR-009", ativo: true }],
    versoes: [
      { contratoId: "p1", tipo: "assinado", versao: 1, caminho: "p1/assinado/a.pdf", hash: "H1" },
      { contratoId: "p1", tipo: "contrato_pdf", versao: 1, caminho: "p1/contrato/falta.pdf", hash: "H2" },
      { contratoId: "p4", tipo: "assinado", versao: 1, caminho: "p4/assinado/b.pdf", hash: "H3" },
      { contratoId: "p4", tipo: "contrato_pdf", versao: 1, caminho: "p4/contrato/c.pdf", hash: null },
    ],
    objetos: ["p1/assinado/a.pdf", "p4/assinado/b.pdf", "p4/contrato/c.pdf", "p1/assinado/solto.pdf"],
    hashDoObjeto: async (c) => (c === "p1/assinado/a.pdf" ? "H1" : c === "p4/assinado/b.pdf" ? "OUTRO" : null),
  });
  assert.deepEqual(r.contratosSemEspelho, ["CTR-003"]); // 001 ainda em elaboração e 005 arquivado não contam
  assert.deepEqual(r.espelhosSemContratoLocal, ["CTR-009"]);
  assert.deepEqual(r.versoesSemArquivo, [{ contratoId: "p1", tipo: "contrato_pdf", versao: 1 }]);
  assert.deepEqual(r.arquivosSemVinculo, ["p1/assinado/solto.pdf"]);
  assert.deepEqual(r.hashDivergente, [{ contratoId: "p4", tipo: "assinado", versao: 1 }]);
  assert.equal(r.hashNaoConferido, 1); // versão sem hash gravado
  assert.deepEqual(r.conferidos, { contratos: 5, espelhos: 3, versoes: 4, arquivos: 4 });
  const sem = await conferir({ locais: [], espelhos: [], versoes: [{ contratoId: "p", tipo: "assinado", versao: 1, caminho: "x", hash: "H" }], objetos: ["x"] });
  assert.equal(sem.hashDivergente.length + sem.hashNaoConferido, 0, "sem a opção de hash, nada é lido");
});

test("GET /adm/conferencia: só o ADM; sem login 401; funcionário 403; importação em andamento não vira 'espelho sem contrato'; nada é gravado", async () => {
  const gateway = { async usuarioDoToken(t: string) { return t === "adm" ? { id: "u1", email: "adm@x.com" } : t === "func" ? { id: "u2", email: "f@x.com" } : null; } } as unknown as GatewayAuth;
  const cadastro = { async perfilPorId(id: string) { return { papel: id === "u1" ? "adm" : "funcionario", ativo: true }; }, async funcionarioPorEmail() { return { id: "f", ativo: true, perfilId: "u2" }; } } as unknown as CadastroAcesso;
  const banco = criarBancoSimulado();
  const pendente = await banco.criarContrato({ titulo: "Imp", empresa: "E", responsavel: "R", etapa: "gestao", elaboracao: "Aprovada internamente", origem: "importado", clausulas: [], mensagens: [], importacaoPendente: true });
  let leituras = 0;
  const fontes: FontesConferencia = {
    async espelhos() { leituras++; return [{ id: "p7", origemCodigo: pendente.codigo, ativo: true }]; },
    async versoes() { return []; },
    async objetos() { return []; },
    async hashDoObjeto() { return null; },
  };
  const app = criarApp(banco, false, { gateway, cadastro }, undefined, undefined, undefined, undefined, undefined, undefined, fontes);
  assert.equal((await app.inject({ method: "GET", url: "/adm/conferencia" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/adm/conferencia", headers: { authorization: "Bearer func" } })).statusCode, 403);
  const ok = await app.inject({ method: "GET", url: "/adm/conferencia", headers: { authorization: "Bearer adm" } });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json().espelhosSemContratoLocal, []);
  assert.equal(leituras, 1);
});
