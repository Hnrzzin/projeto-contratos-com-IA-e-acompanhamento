import { ArrowUp, FileText, Paperclip, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Etiqueta } from "./ui";

const ETAPAS = ["Contexto e minuta", "Revisão humana", "Formalização", "Gestão operacional"];

export function EtapasCiclo({ atual }: { atual: 1 | 2 | 3 | 4 }) {
  return (
    <div className="flex w-full shrink-0 items-center gap-3 rounded-[9px] border border-nv-line bg-white px-3 py-[9px]">
      {ETAPAS.map((nome, i) => {
        const ativa = i + 1 === atual;
        return (
          <div key={nome} className={`flex min-w-0 flex-1 items-center gap-2 rounded-[5px] px-[9px] py-[5px] ${ativa ? "bg-nv-tint" : ""}`}>
            <span className={`rounded-md px-2 py-1 text-[11px] leading-4 font-semibold ${ativa ? "bg-nv-primary text-white" : "bg-nv-step-off text-nv-muted"}`}>
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className={`text-[12px] leading-[17px] whitespace-nowrap ${ativa ? "font-semibold text-nv-primary" : "font-medium text-nv-muted"}`}>{nome}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TituloElaboracao({ trilha, titulo, status }: { trilha: string; titulo: string; status: ReactNode }) {
  return (
    <div className="flex w-full shrink-0 items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] whitespace-pre text-nv-muted">{trilha}</p>
        <h1 className="text-[29px] leading-[41px] font-semibold whitespace-nowrap text-nv-ink">{titulo}</h1>
      </div>
      {status}
    </div>
  );
}

export function PainelConversa({
  children,
  placeholder,
  onEnviar,
  desabilitado,
}: {
  children: ReactNode;
  placeholder: string;
  onEnviar?: (texto: string) => void | Promise<void>;
  desabilitado?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const ativo = !!onEnviar && !desabilitado;
  const enviar = async () => {
    const t = texto.trim();
    if (!ativo || !t) return;
    setTexto("");
    await onEnviar?.(t);
  };
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-nv-line bg-white">
      <div className="flex shrink-0 items-center gap-[10px] px-4 py-[13px]">
        <div className="rounded-[7px] bg-nv-tint p-2 text-nv-primary">
          <Sparkles size={16} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-[14px] leading-5 font-semibold text-nv-ink">Assistente Novale</span>
          <span className="text-[11px] leading-4 text-nv-muted">Conversa de elaboração</span>
        </div>
        <Etiqueta cor="roxa">IA assistiva</Etiqueta>
      </div>
      <div className="h-px shrink-0 bg-nv-line" />
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">{children}</div>
      <div className="flex shrink-0 flex-col gap-[7px] px-4 py-[11px]">
        <div className="flex flex-col gap-2 rounded-lg border border-nv-line bg-white px-3 py-[10px]">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void enviar();
              }
            }}
            disabled={!ativo}
            rows={2}
            placeholder={placeholder}
            aria-label="Mensagem para o assistente"
            className="w-full resize-none bg-transparent text-[13px] leading-[19px] text-nv-ink outline-none placeholder:text-nv-muted disabled:cursor-not-allowed"
          />
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-[6px] text-[11px] leading-4 font-semibold text-nv-muted">
              <Paperclip size={15} />
              Anexar
            </div>
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={!ativo || !texto.trim()}
              aria-label="Enviar mensagem"
              className="rounded-md bg-nv-send p-[7px] text-nv-primary enabled:cursor-pointer enabled:hover:brightness-95 disabled:opacity-60"
            >
              <ArrowUp size={14} />
            </button>
          </div>
        </div>
        <p className="text-[10px] leading-[14px] text-nv-muted">Revise as informações sugeridas antes de confirmar o contrato.</p>
      </div>
    </section>
  );
}

export function PainelDocumento({ subtitulo, etiqueta, children, rodape }: { subtitulo: string; etiqueta: string; children: ReactNode; rodape?: ReactNode }) {
  return (
    <section className="flex min-h-0 w-[462px] shrink-0 flex-col overflow-hidden rounded-xl border border-nv-line bg-nv-panel">
      <div className="flex shrink-0 items-center gap-[10px] bg-white px-[15px] py-[14px]">
        <div className="rounded-[7px] bg-nv-tint p-2 text-nv-primary">
          <FileText size={16} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-[14px] leading-5 font-semibold text-nv-ink">Documento</span>
          <span className="text-[11px] leading-4 text-nv-muted">{subtitulo}</span>
        </div>
        <Etiqueta cor="roxa">{etiqueta}</Etiqueta>
      </div>
      <div className="h-px shrink-0 bg-nv-line" />
      <div className="flex min-h-0 flex-1 flex-col gap-[9px] overflow-auto px-[14px] py-3">{children}</div>
      {rodape}
    </section>
  );
}

export function Estacao({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 w-full flex-1 gap-[14px]">{children}</div>;
}

export function PaginaEstacao({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-[760px] flex-col gap-4 px-[26px] pt-[22px] pb-5">{children}</div>;
}
