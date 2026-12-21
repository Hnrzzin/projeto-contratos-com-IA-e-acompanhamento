// Cálculos de apresentação de prazos e datas (sem dados de demonstração e sem chamadas à API).

export type Prioridade = "Alta" | "Média" | "Baixa";

/** Prioridade derivada só do prazo, sem preenchimento manual (D-75). Limites em validação. */
export function prioridadeDoPrazo(prazo: string | null, hoje: Date = new Date()): Prioridade {
  if (!prazo) return "Baixa";
  const alvo = new Date(`${prazo}T00:00:00`);
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const dias = Math.round((alvo.getTime() - base.getTime()) / 86_400_000);
  if (dias <= 2) return "Alta";
  if (dias <= 7) return "Média";
  return "Baixa";
}

/** AAAA-MM-DD → DD/MM/AAAA, sem fuso. */
export const formatarData = (p: string | null) => (p ? p.split("-").reverse().join("/") : "—");

/** Dias corridos de atraso (0 se não está atrasada). */
export const diasDeAtraso = (prazo: string | null, concluida: boolean, hoje: Date = new Date()) =>
  atrasada(prazo, concluida, hoje) ? Math.round((new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime() - new Date(`${prazo}T00:00:00`).getTime()) / 86_400_000) : 0;

/** Melhoria 4: a partir de quantos dias o atraso é destacado como "muito atrasada" (7 dias, aprovado em D-140). */
export const DIAS_MUITO_ATRASADA = 7;

/** Rótulo do atraso: "Atrasada · N dias" e, a partir de DIAS_MUITO_ATRASADA, "Muito atrasada · N dias" (D-140). */
export const rotuloAtraso = (dias: number) => (dias >= DIAS_MUITO_ATRASADA ? `Muito atrasada · ${dias} dias` : `Atrasada · ${dias} dia${dias === 1 ? "" : "s"}`);

export const atrasada = (prazo: string | null, concluida: boolean, hoje: Date = new Date()) =>
  !concluida && !!prazo && new Date(`${prazo}T00:00:00`) < new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());

/** Data e hora de um instante ISO (com fuso) no formato do Brasil: DD/MM/AAAA. */
export const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
