import type { Contrato } from "../api/contratos";
import { Etiqueta, Status } from "./ui";

/** Chip do estado de elaboração (vocabulário C-01). `comoFinalizado` mostra "Finalizado" só como visual do Figma (P-22, alternativa A). */
export function ChipElaboracao({ c, comoFinalizado }: { c: Contrato; comoFinalizado?: boolean }) {
  if (comoFinalizado && c.elaboracao === "Aprovada internamente") return <Status tom="aprovada">Finalizado</Status>;
  switch (c.elaboracao) {
    case "Aprovada internamente":
      return <Status tom="aprovada">{c.elaboracao}</Status>;
    case "Aguardando informações":
      return <Status tom="pendente">{c.elaboracao}</Status>;
    case "Arquivada":
      return <Status tom="arquivado">{c.elaboracao}</Status>;
    default:
      return <Status tom="andamento">{c.elaboracao}</Status>;
  }
}

export function ChipAssinatura({ c }: { c: Contrato }) {
  const s = c.assinatura;
  if (!s) return <span>—</span>;
  if (s === "Assinada" || s === "Formalizada") return <Etiqueta cor="assinado">{s}</Etiqueta>;
  if (s === "Aguardando envio") return <Etiqueta cor="envio">{s}</Etiqueta>;
  return <Etiqueta cor="roxa">{s}</Etiqueta>;
}

export function signatarios(c: Contrato): string {
  switch (c.assinatura) {
    case "Parcialmente assinada":
      return "1 de 2";
    case "Assinada":
    case "Formalizada":
      return "2 de 2";
    default:
      return "0 de 2";
  }
}

export function Carregando({ erro }: { erro: string | null }) {
  return (
    <p className={`px-[34px] pt-[31px] text-[13px] ${erro ? "text-nv-pend-fg" : "text-nv-muted"}`}>{erro ?? "Carregando…"}</p>
  );
}
