// Modelo de contrato no formato do exemplo da Novale: partes, cláusulas, Anexo I (módulos), Anexo II (cronograma e pagamento),
// Anexo III (concorrentes) e assinaturas. Campos sem dado saem como linha em branco (nunca inventamos dado real).
import type { Contrato } from "../tipos.js";
import { gerarPdf, type Bloco } from "./escrever-pdf.js";

export interface Parte {
  razaoSocial: string;
  fantasia?: string;
  cnpj?: string;
  inscricaoEstadual?: string;
  inscricaoMunicipal?: string;
  endereco?: string;
  email?: string;
  representante?: string;
}
export interface ClausulaModelo { titulo: string; itens: string[] }
export interface DadosContrato {
  titulo: string;
  programa: string;
  contratada: Parte;
  contratante: Parte;
  clausulas: ClausulaModelo[];
  modulos: { n: number; frente: string; abrangencia: string }[];
  cronograma: { n: number; entrega: string; data: string; validacao: string }[];
  pagamentos: { descricao: string; data: string; valor: string }[];
  concorrentes: string[];
  valorTotal?: string;
  local: string;
}

const ORDINAL = "ª";
const ROMANO = ["I", "II", "III"];

function campos(p: Parte, ehContratante: boolean): [string, string][] {
  const base: [string, string][] = [["Razão Social", p.razaoSocial]];
  if (ehContratante) base.push(["Nome Fantasia", p.fantasia ?? ""]);
  base.push(["CNPJ", p.cnpj ?? ""], ["Inscrição Estadual", p.inscricaoEstadual ?? ""]);
  if (!ehContratante) base.push(["Inscrição Municipal", p.inscricaoMunicipal ?? ""]);
  base.push(["Endereço", p.endereco ?? ""], ["E-mail", p.email ?? ""], ["Representante", p.representante ?? ""]);
  return base;
}

export function montarBlocos(d: DadosContrato): Bloco[] {
  const b: Bloco[] = [];
  b.push({ t: "titulo", linhas: d.titulo.toUpperCase().match(/.{1,48}(\s|$)/g)?.map((s) => s.trim()) ?? [d.titulo.toUpperCase()] });
  b.push({ t: "subtitulo", texto: d.programa });
  b.push({ t: "campos", titulo: "CONTRATADA", pares: campos(d.contratada, false) });
  b.push({ t: "campos", titulo: "CONTRATANTE", pares: campos(d.contratante, true) });
  b.push({ t: "paragrafo", texto: "As partes acima qualificadas, doravante denominadas CONTRATADA e CONTRATANTE, celebram o presente Contrato, que se regerá pelas cláusulas e condições seguintes." });

  d.clausulas.forEach((c, i) => {
    const n = i + 1;
    b.push({ t: "secao", texto: `CLÁUSULA ${n}${ORDINAL} — ${c.titulo.toUpperCase()}` });
    c.itens.forEach((t, j) => b.push({ t: "item", numero: `${n}.${j + 1}`, texto: t }));
  });

  b.push({ t: "quebra" });
  b.push({ t: "secao", texto: "ANEXO I — ORGANIZAÇÃO DA ENTREGA" });
  b.push({ t: "paragrafo", texto: "Este Anexo organiza a entrega em módulos e vincula a cada módulo a sua abrangência. O conteúdo de cada requisito é o descrito no documento de escopo." });
  b.push({ t: "tabela", colunas: ["Módulo", "Frente", "Abrangência"], larguras: [0.1, 0.25, 0.65], linhas: d.modulos.map((m) => [String(m.n), m.frente, m.abrangencia]) });

  b.push({ t: "secao", texto: "ANEXO II — CRONOGRAMA DE ETAPAS" });
  b.push({ t: "paragrafo", texto: "Este Anexo define as datas de entrega dos módulos e o calendário de pagamento." });
  b.push({ t: "tabela", colunas: ["Módulo", "Entrega", "Data", "Validação"], larguras: [0.12, 0.43, 0.2, 0.25], linhas: d.cronograma.map((m) => [String(m.n), m.entrega, m.data, m.validacao]) });
  b.push({ t: "paragrafo", texto: "Calendário de pagamento da implantação", negrito: true });
  b.push({ t: "tabela", colunas: ["Parcela", "Vencimento", "Valor"], larguras: [0.5, 0.25, 0.25], linhas: d.pagamentos.map((p) => [p.descricao, p.data, p.valor]) });

  b.push({ t: "secao", texto: "ANEXO III — CONCORRENTES DIRETOS" });
  b.push({ t: "paragrafo", texto: "Relação das empresas consideradas concorrentes diretas pela CONTRATANTE, limitada a 10 (dez) empresas. A ser preenchida pela CONTRATANTE." });
  for (let i = 0; i < 10; i++) b.push({ t: "item", numero: `${i + 1}.`, texto: d.concorrentes[i] ?? "______________________________________________" });

  b.push({ t: "quebra" });
  b.push({ t: "secao", texto: "ASSINATURAS" });
  b.push({ t: "paragrafo", texto: `E por estarem justas e contratadas, as partes assinam o presente instrumento, composto por ${d.clausulas.length} cláusulas e pelos Anexos ${ROMANO.join(", ").replace(/, ([^,]*)$/, " e $1")}, em duas vias de igual teor e forma, na presença das testemunhas abaixo.` });
  b.push({ t: "paragrafo", texto: `${d.local}, ____ de ______________ de ________.` });
  b.push({ t: "assinatura", rotulo: `CONTRATADA · ${d.contratada.razaoSocial}`, detalhe: `${d.contratada.representante || "Representante"}   ·   Cargo: ________________` });
  b.push({ t: "assinatura", rotulo: `CONTRATANTE · ${d.contratante.razaoSocial}`, detalhe: `${d.contratante.representante || "Representante"}   ·   Cargo: ________________` });
  b.push({ t: "paragrafo", texto: "Testemunhas", negrito: true });
  for (const n of [1, 2]) b.push({ t: "paragrafo", texto: `Testemunha ${n}   Nome: ____________________________   CPF: ______________________` });
  return b;
}

export function pdfDoContrato(d: DadosContrato, codigo?: string): Buffer {
  return gerarPdf(montarBlocos(d), {
    titulo: d.titulo,
    cabecalhoEsquerda: `${d.contratada.razaoSocial}${d.contratada.cnpj ? `  |  CNPJ: ${d.contratada.cnpj}` : ""}`,
    cabecalhoDireita: "Documento Confidencial",
    subcabecalho: `Contrato  ·  ${d.programa}${codigo ? `  ·  ${codigo}` : ""}`,
  });
}

/** Parte o texto de uma cláusula do sistema em itens (um por linha ou por frase). */
function itensDoTexto(texto: string): string[] {
  const linhas = texto.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (linhas.length > 1) return linhas;
  return texto.split(/(?<=[.;])\s+(?=[A-ZÀ-Ú])/).map((s) => s.trim()).filter(Boolean);
}

/** Substitui as cláusulas do modelo pelas do contrato aprovado no sistema (rejeitadas ficam de fora). */
export function dadosComClausulasDoContrato(base: DadosContrato, c: Contrato): DadosContrato {
  const doSistema = c.clausulas.filter((x) => x.estado !== "Rejeitada").map((x) => ({ titulo: x.titulo, itens: itensDoTexto(x.texto) }));
  return {
    ...base,
    titulo: c.titulo,
    contratante: { ...base.contratante, razaoSocial: c.empresa },
    clausulas: doSistema.length ? doSistema : base.clausulas,
  };
}
