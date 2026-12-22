import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { validarDados } from "../ia/validar.js";
import { gerarPdf, type Bloco } from "./escrever-pdf.js";
import { dadosComClausulasDoContrato, montarBlocos, pdfDoContrato, type DadosContrato } from "./modelo-contrato.js";

// Dados fictícios.
const textoDoPdf = (pdf: Buffer) => [...pdf.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1")).join("\n");

const bruto = {
  titulo: "Contrato de teste", programa: "Programa Teste", contratada: { razaoSocial: "Alfa Teste Ltda.", fantasia: "ALFA" }, contratante: { razaoSocial: "Beta Teste Ltda." },
  modulos: Array.from({ length: 15 }, (_, i) => ({ frente: `Módulo ${i + 1} — Frente ${i + 1}`, abrangencia: "Escopo do módulo" })),
  cronograma: [{ entrega: "Módulo 1 - Fundação", data: "25/09/2026" }],
  pagamentos: [{ descricao: "1ª parcela", data: "17/09/2026", valor: "R$ 10,00" }, { descricao: "Mensalidade de sustentação", valor: "R$ 6,00" }],
  valorTotal: "R$ 10,00",
  itensPreco: [{ item: "Plataforma web", valor: "R$ 10,00" }],
  mensalidades: [{ faixa: "Até 1.000 ativos", valor: "R$ 6,00" }],
  niveisServico: [{ gravidade: "Crítica", resposta: "1 hora", restabelecimento: "4 horas" }],
  local: "Cidade Teste/UF",
};
const dados = (): DadosContrato => ({
  ...validarDados(bruto),
  clausulas: [
    { titulo: "Preço e pagamento", itens: ["O preço é o da tabela."] },
    { titulo: "Disponibilidade e nível de serviço", itens: ["Atendimento conforme a tabela."] },
    { titulo: "Obrigações", itens: ["A CONTRATADA obriga-se a: a) entregar; b) manter."] },
  ],
});

test("o modelo desenha as tabelas de preço, mensalidade e atendimento nas cláusulas certas e separa alíneas", () => {
  const blocos = montarBlocos(dados());
  const marcas = blocos.flatMap((b) => (b.t === "secao" ? [b.texto] : b.t === "tabela" ? [b.colunas.join("|")] : []));
  assert.deepEqual(marcas.slice(0, 5), ["CLÁUSULA 1ª - PREÇO E PAGAMENTO", "Item|Valor", "Usuários ativos no mês|Mensalidade", "CLÁUSULA 2ª - DISPONIBILIDADE E NÍVEL DE SERVIÇO", "Gravidade|Primeira resposta|Restabelecimento"]);
  assert.deepEqual(blocos.flatMap((b) => (b.t === "item" && b.nivel === 2 ? [`${b.numero} ${b.texto}`] : [])), ["a) entregar;", "b) manter."]);
});

test("anexos: aceitam mais de 12 módulos, sem repetir o número no nome; mensalidade fica fora das parcelas; total ao fim", () => {
  const tabelas = montarBlocos(dados()).flatMap((b) => (b.t === "tabela" ? [b] : []));
  const porColuna = (c: string) => tabelas.find((t) => t.colunas[1] === c)!;
  assert.equal(porColuna("Frente").linhas.length, 15);
  assert.equal(porColuna("Frente").linhas[0]![1], "Frente 1");
  assert.equal(porColuna("Entrega").linhas[0]![1], "Fundação");
  assert.deepEqual(porColuna("Vencimento").linhas, [["1ª parcela", "17/09/2026", "R$ 10,00"]]);
  assert.deepEqual(porColuna("Vencimento").total, ["Total de implantação", "", "R$ 10,00"]);
});

test("parcela da assinatura não recebe data tirada de outro lugar do documento", () => {
  const d = { ...dados(), pagamentos: [{ descricao: "Parcela 1 na assinatura", data: "26/10/2026", valor: "R$ 10,00" }] };
  const t = montarBlocos(d).flatMap((b) => (b.t === "tabela" && b.colunas[1] === "Vencimento" ? [b.linhas] : []));
  assert.equal(t[0]![0]![1], "Na assinatura");
});

test("contrato sem nome de empresa não apaga o que a IA leu; parcela '(assinatura)' também vence na assinatura", () => {
  const c = { titulo: "T", empresa: "Empresa a definir", clausulas: [] } as unknown as Parameters<typeof dadosComClausulasDoContrato>[1];
  assert.equal(dadosComClausulasDoContrato(dados(), c).contratante.razaoSocial, "Beta Teste Ltda.");
  const d = { ...dados(), pagamentos: [{ descricao: "Primeira parcela (assinatura)", data: "", valor: "R$ 10,00" }] };
  assert.equal(montarBlocos(d).flatMap((b) => (b.t === "tabela" && b.colunas[1] === "Vencimento" ? [b.linhas] : []))[0]![0]![1], "Na assinatura");
});

test("o PDF usa as cores do modelo, traz o rodapé com a contratada", () => {
  const t = textoDoPdf(pdfDoContrato(dados(), "CTR-001"));
  assert.match(t, /0\.055 0\.165 0\.373 rg/); // azul-marinho
  for (const s of ["ALFA", "Alfa Teste Ltda.", "Testemunha 2"]) assert.ok(t.includes(s), s);
});

test("tabela que passa de página repete o cabeçalho", () => {
  const blocos: Bloco[] = [{ t: "tabela", colunas: ["COLUNA-X"], larguras: [1], linhas: Array.from({ length: 120 }, (_, i) => [`linha ${i}`]) }];
  const t = textoDoPdf(gerarPdf(blocos, { titulo: "T", cabecalhoEsquerda: "A", cabecalhoDireita: "B", subcabecalho: "C" }));
  assert.ok(t.split("(COLUNA-X)").length - 1 >= 3);
});

test("primeira coluna só fica em destaque quando todas as células dela são rótulos curtos", () => {
  const blocos: Bloco[] = [{ t: "tabela", colunas: ["Parcela"], larguras: [1], linhas: [["curta"], ["uma descrição bem longa de parcela que passa do limite de rótulo"]] }];
  assert.match(textoDoPdf(gerarPdf(blocos, { titulo: "T", cabecalhoEsquerda: "A", cabecalhoDireita: "B", subcabecalho: "C" })), /\/F1 9 Tf [^\n]*\(curta\)/);
});
