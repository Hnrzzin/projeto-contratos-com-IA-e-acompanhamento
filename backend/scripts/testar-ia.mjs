// Teste manual da IA real com dados FICTÍCIOS (use antes de contratos reais, P-24). Variáveis (só os nomes aqui; valores no ambiente):
//   IA_ANTHROPIC=1, CHAVE_ANTHROPIC, MODELO_ANTHROPIC (opcional; padrão claude-sonnet-5-5)
// Mostra só um resumo do resultado; não imprime a chave nem o conteúdo completo.
import { criarProvedorSimulado, provedorDoAmbiente } from "../dist/ia/servico.js";

const ia = provedorDoAmbiente(process.env, (e) => console.log("uso:", JSON.stringify(e)));
console.log("Provedor em uso:", ia.nome, ia.nome === "simulada" ? "(defina IA_ANTHROPIC=1 e CHAVE_ANTHROPIC para a IA real)" : "");
const d = await ia.extrairDados({
  pedido: "Contrato de desenvolvimento e licenciamento da plataforma de pontos para a Aurora Eletrônicos da Amazônia Ltda. (fictícia). São 6 módulos, valor total de R$ 480.000,00 em 4 parcelas. Representante: Marcos Tavares. Foro: São José dos Campos/SP.",
  titulo: "Contrato de desenvolvimento e licenciamento de plataforma digital",
  empresa: "Aurora Eletrônicos da Amazônia Ltda.",
  clausulas: [{ titulo: "Preço e pagamento", texto: "O preço total é de R$ 480.000,00, em 4 parcelas." }],
});
const em = (v) => (v && String(v).trim() ? "preenchido" : "em branco");
console.log({ titulo: d.titulo, contratante: d.contratante.razaoSocial, representante: d.contratante.representante ?? "(vazio)", cnpjContratante: em(d.contratante.cnpj), modulos: d.modulos.length, cronograma: d.cronograma.length, pagamentos: d.pagamentos.length, valorTotal: d.valorTotal ?? "(vazio)", local: d.local || "(vazio)" });
void criarProvedorSimulado;
