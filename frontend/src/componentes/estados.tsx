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

/** Carregando: esqueleto simples e anunciado a leitores de tela. Com erro: a mensagem e "Tentar de novo" (recarrega a página; nada digitado se perde, pois a tela nem abriu). */
export function Carregando({ erro }: { erro: string | null }) {
  if (erro) {
    return (
      <div role="alert" className="mx-4 mt-5 flex flex-wrap items-center gap-3 rounded-[10px] border border-nv-line bg-nv-pend-bg px-[18px] py-[14px] md:mx-[34px] md:mt-[31px]">
        <p className="min-w-0 flex-1 text-[13px] font-semibold text-nv-pend-fg">{erro}</p>
        <button type="button" onClick={() => window.location.reload()} className="shrink-0 cursor-pointer rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
          Tentar de novo
        </button>
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 px-4 pt-5 md:px-[34px] md:pt-[31px]">
      <span className="sr-only">Carregando…</span>
      <div aria-hidden="true" className="nv-esqueleto h-[30px] w-[40%] rounded-md bg-nv-line" />
      <div aria-hidden="true" className="nv-esqueleto h-[14px] w-[60%] rounded-md bg-nv-line" />
      <div aria-hidden="true" className="nv-esqueleto mt-3 h-[120px] w-full rounded-[10px] bg-nv-line" />
    </div>
  );
}
