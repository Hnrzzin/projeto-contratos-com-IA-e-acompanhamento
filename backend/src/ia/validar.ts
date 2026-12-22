// Valida o JSON devolvido pela IA. Nada vindo da IA chega ao PDF, à tela ou ao banco sem passar por aqui.
import type { DadosContrato, Parte } from "../pdf/modelo-contrato.js";
import { ErroIA, type DadosImportacao, type MinutaIA, type RespostaConversa } from "./tipos-ia.js";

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

/** Tabelas complementares: linha sem a primeira coluna ou fora do limite é descartada, sem derrubar o resto da leitura. */
function tabela<C extends string>(v: unknown, campos: readonly C[]): Record<C, string>[] {
  return (Array.isArray(v) ? v : []).slice(0, 30).flatMap((l) => {
    const x = l && typeof l === "object" ? (l as Record<string, unknown>) : {};
    const linha = Object.fromEntries(campos.map((c) => [c, typeof x[c] === "string" ? (x[c] as string).replace(/\s+/g, " ").trim().slice(0, 120) : ""])) as Record<C, string>;
    return linha[campos[0]!] ? [linha] : [];
  });
}

export function validarDados(bruto: unknown): DadosContrato {
  const o = obj(bruto, "raiz");
  const modulos = lista(o.modulos, "modulos", 40).map((m, i) => {
    const x = obj(m, `modulos[${i}]`);
    return { n: i + 1, frente: texto(x.frente, `modulos[${i}].frente`, 300, true)!, abrangencia: texto(x.abrangencia, `modulos[${i}].abrangencia`, 1200) ?? "" };
  });
  if (modulos.length === 0) falha("é preciso ao menos um módulo");
  const cronograma = lista(o.cronograma, "cronograma", 40).map((m, i) => {
    const x = obj(m, `cronograma[${i}]`);
    return { n: i + 1, entrega: texto(x.entrega, `cronograma[${i}].entrega`, 300, true)!, data: texto(x.data, `cronograma[${i}].data`, 300) ?? "", validacao: texto(x.validacao, `cronograma[${i}].validacao`, 300) ?? "" };
  });
  const pagamentos = lista(o.pagamentos, "pagamentos", 24).map((p, i) => {
    const x = obj(p, `pagamentos[${i}]`);
    return { descricao: texto(x.descricao, `pagamentos[${i}].descricao`, 300, true)!, data: texto(x.data, `pagamentos[${i}].data`, 300) ?? "", valor: texto(x.valor, `pagamentos[${i}].valor`, 40) ?? "" };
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
    itensPreco: tabela(o.itensPreco, ["item", "valor"]),
    mensalidades: tabela(o.mensalidades, ["faixa", "valor"]),
    niveisServico: tabela(o.niveisServico, ["gravidade", "resposta", "restabelecimento"]),
    local: texto(o.local, "local", 120) ?? "",
  };
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dataOk = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const iso = v.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1"); // DD/MM/AAAA (padrão brasileiro)
  if (!DATA.test(iso)) return undefined;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : undefined; // data que não existe fica de fora
};
const tipoOk = (v: unknown): "interna" | "externa" | undefined => {
  const t = typeof v === "string" ? v.trim().toLowerCase() : "";
  return t === "interna" || t === "externa" ? t : undefined;
};
const curto = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return t && t.length <= max ? t : undefined;
};

const ANOS_VIGENCIA_LONGA = 10;
/** Datas que não batem entre si. Só avisa (nunca recusa nem corrige): o texto traz só contagens e rótulos fixos. */
function avisosDeCoerencia(d: DadosImportacao): string[] {
  const a: string[] = [];
  const { assinadoEm, vigenciaInicio, vigenciaFim } = d;
  if (assinadoEm && vigenciaInicio && assinadoEm > vigenciaInicio) a.push("A data de assinatura é depois do início da vigência. Confira as duas datas.");
  if (vigenciaInicio && vigenciaFim) {
    if (vigenciaFim === vigenciaInicio) a.push("O início e o fim da vigência são o mesmo dia. Confira.");
    else if (Number(vigenciaFim.slice(0, 4)) - Number(vigenciaInicio.slice(0, 4)) > ANOS_VIGENCIA_LONGA) a.push(`A vigência passa de ${ANOS_VIGENCIA_LONGA} anos. Confira o fim da vigência.`);
    const fora = (d.etapasPontuais ?? []).filter((e) => e.data < vigenciaInicio || e.data > vigenciaFim).length;
    if (fora > 0) a.push(`${fora === 1 ? "1 etapa com data está" : `${fora} etapas com data estão`} fora da vigência. Confira as datas.`);
  }
  return a;
}

/** Valida os dados básicos sugeridos: campo inválido é descartado (fica em branco para a administradora), nunca inventado. */
export function validarImportacao(v: unknown): DadosImportacao {
  const o = obj(v, "dados básicos");
  const saida: DadosImportacao = {};
  let convertidos = 0; // itens aproveitados só depois de converter data ou tipo
  const titulo = curto(o.titulo, 200);
  if (titulo) saida.titulo = titulo;
  const empresa = curto(o.empresa, 200);
  if (empresa) saida.empresa = empresa;
  const cod = curto(o.codigoReferencia, 60);
  if (cod) saida.codigoReferencia = cod;
  for (const k of ["assinadoEm", "vigenciaInicio", "vigenciaFim"] as const) {
    const d = dataOk(o[k]);
    if (d) saida[k] = d;
    if (d && d !== o[k]) convertidos++;
  }
  if (saida.vigenciaInicio && saida.vigenciaFim && saida.vigenciaFim < saida.vigenciaInicio) {
    delete saida.vigenciaInicio;
    delete saida.vigenciaFim;
  }
  if (Array.isArray(o.etapas)) {
    const etapas = o.etapas.slice(0, 20).flatMap((e): NonNullable<DadosImportacao["etapas"]> => {
      const x = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
      const nome = curto(x.nome, 160);
      const dia = typeof x.dia === "number" && Number.isInteger(x.dia) && x.dia >= 1 && x.dia <= 31 ? Math.min(x.dia, 28) : undefined; // 29 a 31 viram 28, com aviso (conta como convertido)
      const tipo = tipoOk(x.tipo);
      if (!nome || !dia || !tipo) return [];
      if (tipo !== x.tipo || dia !== x.dia) convertidos++;
      return [{ nome, dia, tipo }];
    });
    if (etapas.length > 0) saida.etapas = etapas;
  }
  if (Array.isArray(o.etapasPontuais)) {
    const pontuais = o.etapasPontuais.slice(0, 60).flatMap((e): NonNullable<DadosImportacao["etapasPontuais"]> => {
      const x = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
      const nome = curto(x.nome, 160);
      const data = dataOk(x.data);
      const tipo = tipoOk(x.tipo);
      const modulo = curto(x.modulo, 80);
      if (!nome || !data || !tipo) return [];
      if (data !== x.data || tipo !== x.tipo) convertidos++;
      return [{ nome, data, tipo, ...(modulo ? { modulo } : {}) }];
    });
    if (pontuais.length > 0) saida.etapasPontuais = pontuais;
  }
  if (Object.keys(saida).length === 0) falha("nenhum dado básico reconhecido");
  const avisos = [
    ...(convertidos > 0 ? [`${convertidos === 1 ? "1 item teve data ou tipo convertido" : `${convertidos} itens tiveram data ou tipo convertidos`}. Confira antes de cadastrar.`] : []),
    ...avisosDeCoerencia(saida),
  ];
  if (avisos.length > 0) saida.avisos = avisos;
  return saida;
}

/** Valida a primeira minuta: título, empresa e de 1 a 8 cláusulas com título e texto; qualquer falha recusa a resposta (a rota volta à minuta simulada). */
/** Lista de chaves marcadas pela IA; ausente ou fora do formato não derruba a resposta. */
const chaves = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 40) : undefined);

export function validarMinuta(v: unknown): MinutaIA {
  const o = obj(v, "minuta");
  const clausulas = lista(o.clausulas, "clausulas", 8).map((c, i) => {
    const x = obj(c, `clausulas[${i}]`);
    return { titulo: texto(x.titulo, `clausulas[${i}].titulo`, 120, true)!, texto: texto(x.texto, `clausulas[${i}].texto`, 4000, true)! };
  });
  if (clausulas.length === 0) falha("é preciso ao menos uma cláusula");
  return {
    titulo: texto(o.titulo, "titulo", 200, true)!,
    empresa: texto(o.empresa, "empresa", 200) ?? "Empresa a definir",
    clausulas,
    resposta: texto(o.resposta, "resposta", 600) ?? "Preparei uma minuta inicial. Revise as cláusulas no painel ao lado.",
    informados: chaves(o.informados),
  };
}

/** Valida a resposta da conversa: texto de resposta obrigatório; alterações inválidas são descartadas (nunca aplicadas pela metade). */
export function validarConversa(v: unknown): RespostaConversa {
  const o = obj(v, "conversa");
  const resposta = texto(o.resposta, "resposta", 1200, true)!;
  const bruto = Array.isArray(o.alteracoes) ? o.alteracoes.slice(0, 8) : [];
  const alteracoes = bruto.flatMap((a): RespostaConversa["alteracoes"] => {
    const x = a && typeof a === "object" ? (a as Record<string, unknown>) : {};
    const numero = typeof x.numero === "string" || typeof x.numero === "number" ? String(x.numero).trim().padStart(2, "0") : "";
    const t = typeof x.texto === "string" ? x.texto.replace(/\s+/g, " ").trim() : "";
    return /^\d{2}$/.test(numero) && t && t.length <= 4000 ? [{ numero, texto: t }] : [];
  });
  return { resposta, alteracoes, informados: chaves(o.informados) };
}
