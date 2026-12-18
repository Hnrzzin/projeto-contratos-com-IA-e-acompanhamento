// Etapas recorrentes mensais montadas no detalhe do contrato (ADM). Dias corridos; dia de 1 a 28 para existir em todo mês.
import { ErroDominio } from "../tipos.js";
import type { AlteracaoSerie, EtapaNova, TipoEtapa, EdicaoEtapa, EtapaPontualNova } from "./tipos-acomp.js";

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** AAAA-MM-DD de um dia que existe (2027-02-30 não). */
export const dataValida = (v: unknown): v is string =>
  typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const prazoValido = (v: unknown): string => {
  if (!dataValida(v)) throw new ErroDominio("Informe uma data válida (AAAA-MM-DD).", 422);
  return v;
};
const idOuNulo = (v: unknown, qual: string): string | null => {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !UUID.test(v)) throw new ErroDominio(`${qual} inválido.`, 422);
  return v;
};
export function validarMotivo(b: unknown): string | null {
  const m = (b as { motivo?: unknown } | null)?.motivo;
  if (m === undefined || m === null) return null;
  if (typeof m !== "string" || m.trim().length > 300) throw new ErroDominio("O motivo pode ter até 300 caracteres.", 422);
  return m.trim() || null;
}
export function validarObservacao(b: unknown): string {
  const t = (b as { texto?: unknown } | null)?.texto;
  if (typeof t !== "string" || !t.trim() || t.trim().length > 1000) throw new ErroDominio("Escreva a observação (até 1000 caracteres).", 422);
  return t.trim();
}
export function validarEtapaPontual(b: unknown): EtapaPontualNova {
  const x = (b ?? {}) as Record<string, unknown>;
  return { nome: nomeValido(x.nome, true)!, prazo: prazoValido(x.prazo), tipo: tipoValido(x.tipo), moduloId: idOuNulo(x.moduloId, "Módulo"), funcionarioId: idOuNulo(x.funcionarioId, "Funcionário") };
}
/** Edição parcial de etapa pontual; ao menos um campo. */
export function validarEdicaoEtapa(b: unknown): EdicaoEtapa {
  const x = (b ?? {}) as Record<string, unknown>;
  const a: EdicaoEtapa = {};
  if (x.nome !== undefined) a.nome = nomeValido(x.nome, true)!;
  if (x.prazo !== undefined) a.prazo = prazoValido(x.prazo);
  if (x.tipo !== undefined) a.tipo = tipoValido(x.tipo);
  if (x.funcionarioId !== undefined) a.funcionarioId = idOuNulo(x.funcionarioId, "Funcionário");
  if (Object.keys(a).length === 0) throw new ErroDominio("Informe o que alterar (nome, prazo, tipo ou responsável).", 422);
  return a;
}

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
