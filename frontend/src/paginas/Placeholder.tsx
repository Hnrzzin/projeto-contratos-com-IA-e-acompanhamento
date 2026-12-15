import { Info } from "lucide-react";
import { Pagina } from "../componentes/ui";

/** Tela sem referência visual (D-50). Identificada como placeholder. */
export function Placeholder({ titulo }: { titulo: string }) {
  return (
    <Pagina>
      <h1 className="text-[34px] leading-[49px] font-semibold text-nv-ink">{titulo}</h1>
      <div className="flex w-full items-center gap-[14px] rounded-[10px] border border-dashed border-nv-line bg-white px-[18px] py-[14px]">
        <div className="rounded-lg bg-nv-tint p-[10px] text-nv-primary">
          <Info size={17} />
        </div>
        <div className="flex flex-col gap-[3px]">
          <p className="text-[13px] leading-[19px] font-semibold text-nv-ink">Placeholder · pendente de referência</p>
          <p className="text-[12px] leading-[17px] text-nv-muted">
            Esta tela aguarda referência visual (D-50). Nesta entrega do protótipo, só Nova elaboração, Formalização e assinaturas e Gestão operacional estão desenhadas.
          </p>
        </div>
      </div>
    </Pagina>
  );
}
