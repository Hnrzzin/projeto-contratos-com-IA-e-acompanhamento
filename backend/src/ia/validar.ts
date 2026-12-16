// Valida o JSON devolvido pela IA. Nada vindo da IA chega ao PDF, à tela ou ao banco sem passar por aqui.
import type { DadosContrato, Parte } from "../pdf/modelo-contrato.js";
import { ErroIA } from "./tipos-ia.js";

const falha = (m: string): never => {
  throw new ErroIA(`Resposta da IA fora do formato: ${m}`);
};
const obj = (v: unknown, onde: string): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : falha(onde));
const lista = (v: unknown, onde: string, max: number): unknown[] => (Array.isArray(v) && v.length <= max ? v : falha(`${onde} (lista de até ${max})`));
function texto(v: unknown, onde: string, max: number, obrigatorio = false): string | undefined {
  if (v === undefined || v === null || v === "") return obrigatorio ? falha(`${onde} obrigatório`) : undefined;
  if (typeof v !== "string") return falha(`${onde} deve ser texto`);
  const t = v.replace(/\s+/g, " ").trim();
  if (t.length > max) return falha(`${onde} passa de ${max} caracteres`);
  if (!t) return obrigatorio ? falha(`${onde} obrigatório`) : undefined;
  return t;
}
function parte(v: unknown, onde: string, padrao: string): Parte {
  const o = obj(v, onde);
  return {
    razaoSocial: texto(o.razaoSocial, `${onde}.razaoSocial`, 200) ?? padrao,
    fantasia: texto(o.fantasia, `${onde}.fantasia`, 200),
    cnpj: texto(o.cnpj, `${onde}.cnpj`, 30),
    inscricaoEstadual: texto(o.inscricaoEstadual, `${onde}.inscricaoEstadual`, 40),
    inscricaoMunicipal: texto(o.inscricaoMunicipal, `${onde}.inscricaoMunicipal`, 40),
    endereco: texto(o.endereco, `${onde}.endereco`, 300),
    email: texto(o.email, `${onde}.email`, 200),
    representante: texto(o.representante, `${onde}.representante`, 200),
  };
}

export function validarDados(bruto: unknown): DadosContrato {
  const o = obj(bruto, "raiz");
  const modulos = lista(o.modulos, "modulos", 12).map((m, i) => {
    const x = obj(m, `modulos[${i}]`);
    return { n: i + 1, frente: texto(x.frente, `modulos[${i}].frente`, 120, true)!, abrangencia: texto(x.abrangencia, `modulos[${i}].abrangencia`, 600) ?? "" };
  });
  if (modulos.length === 0) falha("é preciso ao menos um módulo");
  const cronograma = lista(o.cronograma, "cronograma", 12).map((m, i) => {
    const x = obj(m, `cronograma[${i}]`);
    return { n: i + 1, entrega: texto(x.entrega, `cronograma[${i}].entrega`, 120, true)!, data: texto(x.data, `cronograma[${i}].data`, 40) ?? "", validacao: texto(x.validacao, `cronograma[${i}].validacao`, 80) ?? "" };
  });
  const pagamentos = lista(o.pagamentos, "pagamentos", 24).map((p, i) => {
    const x = obj(p, `pagamentos[${i}]`);
    return { descricao: texto(x.descricao, `pagamentos[${i}].descricao`, 120, true)!, data: texto(x.data, `pagamentos[${i}].data`, 40) ?? "", valor: texto(x.valor, `pagamentos[${i}].valor`, 40) ?? "" };
  });
  const concorrentes = lista(o.concorrentes ?? [], "concorrentes", 10).map((c, i) => texto(c, `concorrentes[${i}]`, 120, true)!);
  return {
    titulo: texto(o.titulo, "titulo", 200, true)!,
    programa: texto(o.programa, "programa", 200) ?? "",
    contratada: parte(o.contratada, "contratada", "NOVALE (dados da contratada a preencher)"),
    contratante: parte(o.contratante, "contratante", "Contratante (a preencher)"),
    clausulas: [], // as cláusulas do PDF são as do sistema (revisadas pelo ADM); a IA não as substitui
    modulos,
    cronograma,
    pagamentos,
    concorrentes,
    valorTotal: texto(o.valorTotal, "valorTotal", 40),
    local: texto(o.local, "local", 120) ?? "",
  };
}
