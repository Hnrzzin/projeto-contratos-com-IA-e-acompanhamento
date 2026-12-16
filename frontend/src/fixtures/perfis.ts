// T-031: não há mais dados de demonstração aqui; só cálculos de apresentação.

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

export const atrasada = (prazo: string | null, concluida: boolean, hoje: Date = new Date()) =>
  !concluida && !!prazo && new Date(`${prazo}T00:00:00`) < new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
