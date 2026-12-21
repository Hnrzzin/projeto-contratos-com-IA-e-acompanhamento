import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { baixarArquivo } from "../api/backend";

/** Baixa os prazos em aberto num arquivo .ics (abre no Outlook, Google Agenda, celular). */
export function BotaoCalendario({ caminho, nome, rotulo }: { caminho: string; nome: string; rotulo: string }) {
  const [erro, setErro] = useState("");
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={() => { setErro(""); void baixarArquivo(caminho, nome).catch((e: Error) => setErro(e.message)); }} className="inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
        <CalendarDays size={14} aria-hidden="true" />
        {rotulo}
      </button>
      {erro && <span role="alert" className="text-[11px] text-nv-rej-fg">{erro}</span>}
    </span>
  );
}
