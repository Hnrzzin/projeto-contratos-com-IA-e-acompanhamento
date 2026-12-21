import { useState } from "react";
import { BOTAO } from "./ui";

/** Janelinha de confirmação do ADM com observação opcional (até 1000 caracteres). Confirmar envia o texto aparado, ou nada se estiver em branco. */
export function PainelObservacao({ confirmar, ocupado, aoConfirmar, aoCancelar }: { confirmar: string; ocupado: boolean; aoConfirmar: (observacao: string | undefined) => void; aoCancelar: () => void }) {
  const [texto, setTexto] = useState("");
  return (
    <div className="flex w-full max-w-[420px] flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-step-off p-3">
      <label className="flex flex-col gap-1 text-[12px] font-semibold text-nv-ink">
        Observação (opcional)
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={1000}
          rows={3}
          className="rounded-[7px] border border-nv-btn-line bg-white px-2 py-[6px] text-[12px] font-normal text-nv-ink"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={ocupado} onClick={() => aoConfirmar(texto.trim() || undefined)} className="rounded-[7px] bg-nv-primary px-3 py-[6px] text-[12px] font-semibold text-white disabled:opacity-50">{confirmar}</button>
        <button type="button" disabled={ocupado} onClick={aoCancelar} className={BOTAO.link}>Cancelar</button>
      </div>
    </div>
  );
}
