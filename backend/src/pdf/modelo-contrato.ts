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
  /** Composição do preço, tabela da mensalidade e níveis de serviço: só quando o material traz. */
  itensPreco?: { item: string; valor: string }[];
  mensalidades?: { faixa: string; valor: string }[];
  niveisServico?: { gravidade: string; resposta: string; restabelecimento: string }[];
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
  b.push({ t: "titulo", linhas: quebrarTitulo(d.titulo.toUpperCase()) });
  if (d.programa) b.push({ t: "subtitulo", texto: d.programa });
  b.push({ t: "campos", titulo: "CONTRATADA", pares: campos(d.contratada, false) });
  b.push({ t: "campos", titulo: "CONTRATANTE", pares: campos(d.contratante, true) });
  b.push({ t: "paragrafo", texto: "As partes acima qualificadas, doravante denominadas CONTRATADA e CONTRATANTE, celebram o presente Contrato, que se regerá pelas cláusulas e condições seguintes." });

  // Cada tabela entra uma vez, na primeira cláusula cujo título trata do assunto; sem cláusula assim, vai para o Anexo II.
  const pendentes: { onde: RegExp; blocos: Bloco[] }[] = [
    { onde: /pre[çc]o|pagamento|valor/i, blocos: tabelasDePreco(d) },
    { onde: /disponibilidade|n[íi]ve(l|is) de servi|sla|atendimento|suporte|obriga/i, blocos: tabelaDeServico(d) },
  ];
  d.clausulas.forEach((c, i) => {
    const n = i + 1;
    b.push({ t: "secao", texto: `CLÁUSULA ${n}${ORDINAL} - ${c.titulo.toUpperCase()}` });
    c.itens.forEach((t, j) => {
      const [caput, ...alineas] = t.split(ALINEA);
      b.push({ t: "item", numero: `${n}.${j + 1}`, texto: caput! });
      for (const a of alineas) {
        const [, marca, resto] = a.match(/^(\S+\))\s+([\s\S]*)$/) ?? [];
        b.push({ t: "item", numero: marca ?? "-", texto: resto ?? a, nivel: 2 });
      }
    });
    for (const p of pendentes) if (p.blocos.length && p.onde.test(c.titulo)) b.push(...p.blocos.splice(0));
  });

  b.push({ t: "quebra" });
  b.push({ t: "secao", texto: "ANEXO I — ORGANIZAÇÃO DA ENTREGA" });
  b.push({ t: "paragrafo", texto: "Este Anexo organiza a entrega em módulos e vincula a cada módulo a sua abrangência. O conteúdo de cada requisito é o descrito no documento de escopo." });
  b.push({ t: "tabela", colunas: ["Módulo", "Frente", "Abrangência"], larguras: [0.1, 0.25, 0.65], linhas: linhasOuADefinir(d.modulos.map((m) => [String(m.n), semModulo(m.frente), m.abrangencia]), 3) });

  b.push({ t: "secao", texto: "ANEXO II — CRONOGRAMA DE ETAPAS" });
  b.push({ t: "paragrafo", texto: "Este Anexo define as datas de entrega dos módulos e o calendário de pagamento." });
  b.push({ t: "tabela", colunas: ["Módulo", "Entrega", "Data", "Validação"], larguras: [0.12, 0.43, 0.2, 0.25], linhas: linhasOuADefinir(d.cronograma.map((m) => [String(m.n), semModulo(m.entrega), m.data, m.validacao]), 4) });
  b.push({ t: "paragrafo", texto: "Calendário de pagamento da implantação", negrito: true });
  b.push({ t: "tabela", colunas: ["Parcela", "Vencimento", "Valor"], larguras: [0.5, 0.25, 0.25], linhas: linhasOuADefinir(d.pagamentos.filter((p) => !/mensalidade/i.test(p.descricao)).map((p) => [p.descricao, /assinatura/i.test(p.descricao) && !/aceite/i.test(p.descricao) ? "Na assinatura" : p.data, p.valor]), 3), ...(d.valorTotal ? { total: ["Total de implantação", "", d.valorTotal] } : {}) });
  for (const p of pendentes) b.push(...p.blocos); // tabela sem cláusula do assunto não se perde

  b.push({ t: "secao", texto: "ANEXO III — CONCORRENTES DIRETOS" });
  b.push({ t: "paragrafo", texto: "Relação das empresas consideradas concorrentes diretas pela CONTRATANTE, limitada a 10 (dez) empresas. A ser preenchida pela CONTRATANTE." });
  for (let i = 0; i < 10; i++) b.push({ t: "item", numero: `${i + 1}.`, texto: d.concorrentes[i] ?? "______________________________________________" });

  b.push({ t: "quebra" });
  b.push({ t: "secao", texto: "ASSINATURAS" });
  b.push({ t: "paragrafo", texto: `E por estarem justas e contratadas, as partes assinam o presente instrumento, composto por ${d.clausulas.length} cláusulas e pelos Anexos ${ROMANO.join(", ").replace(/, ([^,]*)$/, " e $1")}, em duas vias de igual teor e forma, na presença das testemunhas abaixo.` });
  b.push({ t: "paragrafo", texto: "Local e data: ____________, ____ de __________ de ______" });
  b.push({ t: "assinatura", rotulo: `CONTRATADA · ${d.contratada.razaoSocial}`, detalhe: `${d.contratada.representante || "Representante"}   ·   Cargo: ________________` });
  b.push({ t: "assinatura", rotulo: `CONTRATANTE · ${d.contratante.razaoSocial}`, detalhe: `${d.contratante.representante || "Representante"}   ·   Cargo: ________________` });
  b.push({ t: "testemunhas" });
  return b;
}

const AVISO_SIMULACAO = "SIMULAÇÃO — SEM VALIDADE";

export function pdfDoContrato(d: DadosContrato, codigo?: string, simulado = false): Buffer {
  const aviso: Bloco[] = simulado ? [{ t: "paragrafo", texto: `${AVISO_SIMULACAO}. Documento de demonstração: não assinar nem enviar como contrato.`, negrito: true }] : [];
  return gerarPdf([...aviso, ...montarBlocos(d)], {
    titulo: d.titulo,
    marca: d.contratada.fantasia || d.contratada.razaoSocial,
    cabecalhoEsquerda: `${d.contratada.fantasia ? `${d.contratada.fantasia} - ` : ""}${d.contratada.razaoSocial}${d.contratada.cnpj ? `  |  CNPJ: ${d.contratada.cnpj}` : ""}`,
    cabecalhoDireita: simulado ? AVISO_SIMULACAO : "Documento Confidencial",
    subcabecalho: ["Contrato", d.programa, codigo, simulado ? AVISO_SIMULACAO : ""].filter(Boolean).join("  ·  "),
  });
}

/** Alíneas escritas no meio do texto ("...: a) x; b) y") viram linhas próprias. */
const ALINEA = /(?<=[:;])\s+(?=(?:[a-z]|[ivx]{1,4})\)\s|\((?:[a-z]|[ivx]{1,4})\)\s)/;
/** A tabela já tem a coluna do módulo: "Módulo 1 — Fundação" vira "Fundação". */
const semModulo = (s: string) => s.replace(/^\s*m[óo]dulo\s+\d+\s*[-–—:.]\s*/i, "") || s;

function tabelasDePreco(d: DadosContrato): Bloco[] {
  const b: Bloco[] = [];
  if (d.itensPreco?.length) b.push({ t: "tabela", colunas: ["Item", "Valor"], larguras: [0.6, 0.4], linhas: linhasOuADefinir(d.itensPreco.map((p) => [p.item, p.valor]), 2), ...(d.valorTotal ? { total: ["Valor total de implantação", d.valorTotal] } : {}) });
  if (d.mensalidades?.length) b.push({ t: "tabela", colunas: ["Usuários ativos no mês", "Mensalidade"], larguras: [0.6, 0.4], linhas: linhasOuADefinir(d.mensalidades.map((m) => [m.faixa, m.valor]), 2) });
  return b;
}

function tabelaDeServico(d: DadosContrato): Bloco[] {
  return d.niveisServico?.length ? [{ t: "tabela", colunas: ["Gravidade", "Primeira resposta", "Restabelecimento"], larguras: [0.34, 0.33, 0.33], linhas: linhasOuADefinir(d.niveisServico.map((n) => [n.gravidade, n.resposta, n.restabelecimento]), 3) }] : [];
}

/** Célula ou tabela sem dado aparece como "A definir", nunca em branco. */
function linhasOuADefinir(linhas: string[][], colunas: number): string[][] {
  return (linhas.length ? linhas : [Array<string>(colunas).fill("")]).map((l) => l.map((c) => c || "A definir"));
}

/** Parte o texto de uma cláusula em itens, só em fim de frase; linha que termina em ";", ":" ou "," continua na seguinte. */
function itensDoTexto(texto: string): string[] {
  const paragrafos: string[] = [];
  for (const linha of texto.split(/\n+/).map((s) => s.trim()).filter(Boolean)) {
    const antes = paragrafos.at(-1);
    if (antes && /[;:,]$/.test(antes)) paragrafos[paragrafos.length - 1] = `${antes} ${linha}`;
    else paragrafos.push(linha);
  }
  return paragrafos.flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/));
}

/** "1. OBJETO" → "OBJETO": o modelo já numera a cláusula. */
/** Linhas de até 48 caracteres; palavra maior é partida, nunca descartada. */
export function quebrarTitulo(titulo: string): string[] {
  return titulo.match(/\S.{0,47}(?=\s|$)|\S{48}/g)?.map((s) => s.trim()) ?? [titulo];
}
const semNumeracao = (titulo: string) => titulo.replace(/^\s*\d+(\.\d+)*\s*[.)\-–—:]\s*/, "") || titulo;

/** Substitui as cláusulas do modelo pelas do contrato aprovado no sistema (rejeitadas ficam de fora). */
export function dadosComClausulasDoContrato(base: DadosContrato, c: Contrato): DadosContrato {
  const doSistema = c.clausulas.filter((x) => x.estado !== "Rejeitada").map((x) => ({ titulo: semNumeracao(x.titulo), itens: itensDoTexto(x.texto) }));
  return {
    ...base,
    titulo: c.titulo,
    // "Empresa a definir" é marcador da minuta: não apaga o nome que a leitura achou nos documentos.
    contratante: { ...base.contratante, razaoSocial: /a definir/i.test(c.empresa) ? base.contratante.razaoSocial : c.empresa },
    clausulas: doSistema.length ? doSistema : base.clausulas,
  };
}
