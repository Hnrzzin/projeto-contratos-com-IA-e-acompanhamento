// Etapas recorrentes mensais montadas no detalhe do contrato (ADM). Dias corridos; dia de 1 a 28 para existir em todo mês.
import { ErroDominio } from "../tipos.js";
import type { AlteracaoSerie, EtapaNova, TipoEtapa } from "./tipos-acomp.js";

export const DIA_MAXIMO_SERIE = 28;
export const MAX_REPETICOES_SERIE = 60;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

function nomeValido(v: unknown, obrigatorio: boolean): string | undefined {
  if (v === undefined || v === null) {
    if (obrigatorio) throw new ErroDominio("Informe o nome da etapa.", 422);
    return undefined;
  }
  if (typeof v !== "string" || !v.trim() || v.trim().length > 160) throw new ErroDominio("O nome da etapa deve ter de 1 a 160 caracteres.", 422);
  return v.trim().replace(/[\u0000-\u001f]/g, " ");
}
const diaValido = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > DIA_MAXIMO_SERIE) throw new ErroDominio(`O dia deve ser um número de 1 a ${DIA_MAXIMO_SERIE}.`, 422);
  return v;
};
const tipoValido = (v: unknown): TipoEtapa => {
  if (v !== "interna" && v !== "externa") throw new ErroDominio("Informe se a etapa é interna ou externa.", 422);
  return v;
};

/** Pedido de nova série: nome, tipo, dia, primeiro e último mês (AAAA-MM). Devolve a etapa mensal pronta para criar. */
export function validarNovaSerie(b: unknown): EtapaNova {
  const x = (b ?? {}) as Record<string, unknown>;
  const nome = nomeValido(x.nome, true)!;
  const tipo = tipoValido(x.tipo);
  const dia = diaValido(x.dia);
  if (typeof x.inicio !== "string" || !MES.test(x.inicio)) throw new ErroDominio("Informe o mês da primeira repetição.", 422);
  if (typeof x.ate !== "string" || !MES.test(x.ate)) throw new ErroDominio("Informe o mês da última repetição.", 422);
  if (x.ate < x.inicio) throw new ErroDominio("O mês da última repetição não pode ser antes do primeiro.", 422);
  const [ai, mi] = x.inicio.split("-").map(Number) as [number, number];
  const [af, mf] = x.ate.split("-").map(Number) as [number, number];
  if ((af - ai) * 12 + (mf - mi) + 1 > MAX_REPETICOES_SERIE) throw new ErroDominio(`No máximo ${MAX_REPETICOES_SERIE} repetições por etapa.`, 422);
  const dd = String(dia).padStart(2, "0");
  return { nome, tipo, prazo: `${x.inicio}-${dd}`, recorrencia: "mensal", ate: `${x.ate}-${dd}` };
}

/** Alteração parcial de uma série; ao menos um campo. */
export function validarAlteracaoSerie(b: unknown): AlteracaoSerie {
  const x = (b ?? {}) as Record<string, unknown>;
  const a: AlteracaoSerie = {};
  if (x.nome !== undefined) a.nome = nomeValido(x.nome, true)!;
  if (x.tipo !== undefined) a.tipo = tipoValido(x.tipo);
  if (x.dia !== undefined) a.dia = diaValido(x.dia);
  if (Object.keys(a).length === 0) throw new ErroDominio("Informe o que alterar (nome, tipo ou dia).", 422);
  return a;
}
