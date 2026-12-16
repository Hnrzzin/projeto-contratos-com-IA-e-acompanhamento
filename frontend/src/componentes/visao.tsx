import { Compass } from "lucide-react";

/** Selo curto usado no menu e nos títulos das áreas que ainda não são MVP. */
export function SeloVisao({ escuro }: { escuro?: boolean }) {
  return (
    <span
      className={`rounded-[5px] border border-dashed px-[5px] py-[1px] text-[9px] leading-[13px] font-bold tracking-[1px] ${
        escuro ? "border-nv-bar-text/50 text-nv-bar-text" : "border-nv-muted/60 text-nv-muted"
      }`}
    >
      VISÃO
    </span>
  );
}

/** Aviso fixo: a área faz parte da visão do produto, mas não é funcionalidade confirmada para o MVP. */
export function AvisoVisao({ children }: { children?: string }) {
  return (
    <div role="note" className="flex w-full items-start gap-[10px] rounded-[10px] border border-dashed border-nv-line bg-nv-panel px-4 py-3">
      <Compass size={16} className="mt-px shrink-0 text-nv-muted" />
      <p className="text-[12px] leading-[18px] text-nv-muted">
        <strong className="font-semibold text-nv-ink">Visão do produto.</strong>{" "}
        {children ?? "Esta área mostra como o sistema pode evoluir depois da elaboração contratual. Ainda não é uma funcionalidade confirmada para o MVP. Dados fictícios."}
      </p>
    </div>
  );
}
