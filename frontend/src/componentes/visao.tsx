import { Compass } from "lucide-react";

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
