import { AlertTriangle, Paperclip } from "lucide-react";
import { blocos } from "../util/mensagem";

/** Resposta do assistente em parágrafos, listas, aviso destacado e nota do anexo. */
export function TextoMensagem({ texto }: { texto: string }) {
  return (
    <div className="flex flex-col gap-2 text-[12px] leading-[18px] text-nv-ink">
      {blocos(texto).map((b, i) =>
        b.tipo === "lista" ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-4 marker:text-nv-primary">
            {b.itens.map((x, j) => (
              <li key={j}>{x.rotulo && <span className="font-semibold">{x.rotulo}: </span>}{x.texto}</li>
            ))}
          </ul>
        ) : b.tipo === "p" ? (
          <p key={i}>{b.texto}</p>
        ) : (
          <p key={i} className={`flex gap-[6px] rounded-[7px] px-[9px] py-[6px] text-[11px] leading-4 ${b.tipo === "aviso" ? "bg-nv-pend-bg text-nv-pend-fg" : "border border-nv-btn-line bg-white text-nv-muted"}`}>
            {b.tipo === "aviso" ? <AlertTriangle size={13} className="mt-px shrink-0" aria-hidden="true" /> : <Paperclip size={13} className="mt-px shrink-0" aria-hidden="true" />}
            <span>{b.texto}</span>
          </p>
        ),
      )}
    </div>
  );
}
