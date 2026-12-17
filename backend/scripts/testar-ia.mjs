// Teste manual da IA real com dados FICTÍCIOS ou ANONIMIZADOS (nunca contrato real). Variáveis (só os nomes; valores no ambiente):
//   OpenRouter: IA_PROVEDOR=openrouter, CHAVE_OPENROUTER, MODELOS_OPENROUTER (opcional, lista separada por vírgula), LIMITE_DIARIO_OPENROUTER (opcional)
//   Anthropic:  IA_ANTHROPIC=1 (ou IA_PROVEDOR=anthropic), CHAVE_ANTHROPIC, MODELO_ANTHROPIC (opcional)
//   PDF_TESTE (opcional): caminho de um PDF FICTÍCIO/ANONIMIZADO para testar a leitura de PDF
// Mostra só um resumo (provedor, modelo, tempo, tokens e quais campos vieram); não imprime a chave nem o conteúdo.
import { readFileSync } from "node:fs";
import { provedorDoAmbiente } from "../dist/ia/servico.js";

const ia = provedorDoAmbiente(process.env, (e) => console.log("uso:", JSON.stringify(e)));
console.log("Provedor em uso:", ia.nome, ia.nome === "simulada" ? "(defina IA_PROVEDOR=openrouter e CHAVE_OPENROUTER para a IA real)" : "");
const documentos = process.env.PDF_TESTE ? [{ nome: "documento.pdf", pdfBase64: readFileSync(process.env.PDF_TESTE).toString("base64") }] : undefined;
if (documentos) console.log("PDF anexado:", `${Math.round(documentos[0].pdfBase64.length * 0.75 / 1024)} KB (use só cópia fictícia/anonimizada)`);
const t0 = Date.now();
try {
  const d = await ia.extrairDados({
    pedido: "Contrato de desenvolvimento e licenciamento da plataforma de pontos para a Aurora Eletrônicos da Amazônia Ltda. (fictícia). São 6 módulos, valor total de R$ 480.000,00 em 4 parcelas. Representante: Marcos Tavares. Foro: São José dos Campos/SP.",
    titulo: "Contrato de desenvolvimento e licenciamento de plataforma digital",
    empresa: "Aurora Eletrônicos da Amazônia Ltda.",
    clausulas: [{ titulo: "Preço e pagamento", texto: "O preço total é de R$ 480.000,00, em 4 parcelas." }],
    documentos,
  });
  const em = (v) => (v && String(v).trim() ? "preenchido" : "em branco");
  console.log(`OK em ${Date.now() - t0} ms`, { tituloPreenchido: em(d.titulo), contratante: em(d.contratante.razaoSocial), cnpjContratante: em(d.contratante.cnpj), modulos: d.modulos.length, cronograma: d.cronograma.length, pagamentos: d.pagamentos.length, valorTotal: em(d.valorTotal), local: em(d.local) });
} catch (e) {
  console.log(`FALHOU em ${Date.now() - t0} ms:`, e instanceof Error ? e.message : "erro", e?.limite ? "(limite diário)" : "");
  process.exitCode = 1;
}
