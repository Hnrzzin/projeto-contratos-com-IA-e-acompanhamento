import assert from "node:assert/strict";
import { test } from "node:test";
import { criarApp } from "../app.js";
import { criarBancoSqlite } from "../banco-sqlite.js";
import { simularIA } from "../pdf/ia-simulada.js";
import { criarServicoDados } from "./servico.js";
import type { EntradaConversa, EntradaExtracao, ProvedorIA } from "./tipos-ia.js";

// Sem rede. Dados fictícios.
const anexo = (arquivo: string, texto: string) => ({ arquivo, tamanho: "1 KB", texto });

test("o texto do anexo confirmado segue nas mensagens seguintes e na leitura do PDF; sem confirmação não fica guardado", async () => {
  const conversas: EntradaConversa[] = [];
  const extracoes: EntradaExtracao[] = [];
  const ia = {
    nome: "openrouter",
    elaborarMinuta: async () => ({ titulo: "T", empresa: "E", clausulas: [{ titulo: "Objeto", texto: "x" }], resposta: "ok" }),
    conversar: async (e: EntradaConversa) => { conversas.push(e); return { resposta: "ok", alteracoes: [] }; },
    extrairDados: async (e: EntradaExtracao) => { extracoes.push(e); return simularIA("x"); },
  } as ProvedorIA;
  const banco = criarBancoSqlite(":memory:", { semDadosIniciais: true });
  const servico = criarServicoDados(ia, { enviarDocumentos: true, lerAnexos: banco.lerAnexos });
  const app = criarApp(banco, false, undefined, undefined, undefined, undefined, undefined, servico);
  const enviar = async (url: string, payload: object) => (await app.inject({ method: "POST", url, payload })).json();

  const c = await enviar("/elaboracoes", { mensagem: "Contrato", anexo: anexo("a.txt", "TEXTO-A"), confirmaEnvioIA: true });
  const rota = `/contratos/${c.codigo}/mensagens`;
  await enviar(rota, { mensagem: "segundo", anexo: anexo("b.txt", "TEXTO-B"), confirmaEnvioIA: true });
  await enviar(rota, { mensagem: "terceiro", anexo: anexo("c.txt", "NAO-CONFIRMADO"), confirmaEnvioIA: false });
  const depois = await enviar(rota, { mensagem: "quarto" });

  assert.match(conversas[0]!.anexo!, /TEXTO-A[\s\S]*TEXTO-B/);
  assert.match(conversas[2]!.anexo!, /TEXTO-A[\s\S]*TEXTO-B/);
  assert.doesNotMatch(conversas[2]!.anexo!, /NAO-CONFIRMADO/);
  assert.doesNotMatch(JSON.stringify(depois), /TEXTO-A/); // o texto não volta para a tela

  await servico.dadosDoContrato((await banco.buscarContrato(c.codigo))!);
  assert.match(extracoes[0]!.pedido, /TEXTO-A[\s\S]*TEXTO-B/);

  // Envio de documentos desligado depois: o que estava guardado não sai.
  await criarServicoDados(ia, { lerAnexos: banco.lerAnexos }).dadosDoContrato((await banco.buscarContrato(c.codigo))!);
  assert.doesNotMatch(extracoes[1]!.pedido, /TEXTO-A/);
  banco.fechar();
});
