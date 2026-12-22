import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSqlite } from "../banco-sqlite.js";
import { simularIA } from "../pdf/ia-simulada.js";
import { criarServicoDados } from "./servico.js";
import type { ProvedorIA } from "./tipos-ia.js";

// Sem rede. Dados fictícios.
const anexo = (arquivo: string, texto: string) => ({ arquivo, tamanho: "1 KB", texto });

test("a primeira mensagem aceita dois arquivos: a minuta recebe os dois e ambos ficam guardados", async () => {
  const minutas: string[] = [];
  const ia = {
    nome: "openrouter",
    elaborarMinuta: async (e: { anexo?: string }) => { minutas.push(e.anexo ?? ""); return { titulo: "T", empresa: "E", clausulas: [{ titulo: "Objeto", texto: "x" }], resposta: "ok" }; },
    extrairDados: async () => simularIA("x"),
  } as unknown as ProvedorIA;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, criarServicoDados(ia, { enviarDocumentos: true, lerAnexos: banco.lerAnexos }));
  const enviar = (payload: object) => app.inject({ method: "POST", url: "/elaboracoes", payload });

  const c = (await enviar({ mensagem: "Contrato", anexo: [anexo("tecnico.txt", "TEXTO-TECNICO"), anexo("juridico.txt", "TEXTO-JURIDICO")], confirmaEnvioIA: true })).json();
  assert.match(minutas[0]!, /tecnico\.txt[\s\S]*TEXTO-TECNICO[\s\S]*juridico\.txt[\s\S]*TEXTO-JURIDICO/);
  assert.equal(c.mensagens[0].anexo.arquivo, "tecnico.txt, juridico.txt");
  assert.equal((await banco.lerAnexos(c.codigo)).length, 2);

  const grande = anexo("g.txt", "x".repeat(30_000));
  assert.equal((await enviar({ mensagem: "m", anexo: [grande, grande, grande], confirmaEnvioIA: true })).statusCode, 422);
  banco.fechar();
});
