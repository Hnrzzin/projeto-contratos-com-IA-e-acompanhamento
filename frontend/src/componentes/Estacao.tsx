import { ArrowUp, FileText, Paperclip, Sparkles, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { api, type AnexoLido } from "../api/contratos";
import { Etiqueta } from "./ui";

export function TituloElaboracao({ trilha, titulo, status }: { trilha: string; titulo: string; status: ReactNode }) {
  return (
    <div className="flex w-full shrink-0 flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-[3px]">
        <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] whitespace-pre text-nv-muted">{trilha}</p>
        <h1 className="text-[29px] leading-[41px] font-semibold text-nv-ink">{titulo}</h1>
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
  /** `false`: não foi enviado; o texto e o anexo ficam para tentar de novo. */
  onEnviar?: (texto: string, anexos?: AnexoLido[]) => unknown;
  desabilitado?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const [anexos, setAnexos] = useState<AnexoLido[]>([]);
  const [lendo, setLendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroAnexo, setErroAnexo] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ativo = !!onEnviar && !desabilitado;
  const podeEnviar = ativo && !lendo && !enviando && (!!texto.trim() || anexos.length > 0);
  const enviar = async () => {
    const t = texto.trim();
    if (!podeEnviar) return;
    const a = anexos.length ? anexos : undefined;
    setEnviando(true);
    try {
      if ((await onEnviar?.(t, a)) !== false) {
        setTexto("");
        setAnexos([]);
      }
    } finally {
      setEnviando(false);
    }
  };
  const escolher = async (arquivos: File[]) => {
    if (!arquivos.length) return;
    setErroAnexo(null);
    setLendo(true);
    try {
      for (const arquivo of arquivos) {
        const lido = await api.lerAnexo(arquivo);
        // Escolher de novo o mesmo nome troca o arquivo, sem duplicar.
        setAnexos((atuais) => [...atuais.filter((a) => a.arquivo !== lido.arquivo), lido]);
      }
    } catch (e) {
      setErroAnexo((e as Error).message);
    } finally {
      setLendo(false);
    }
  };
  return (
    <section className="flex min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-nv-line bg-white md:min-h-0">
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
            disabled={!ativo || enviando}
            rows={2}
            placeholder={placeholder}
            aria-label="Mensagem para o assistente"
            className="w-full resize-none bg-transparent text-[13px] leading-[19px] text-nv-ink outline-none placeholder:text-nv-muted disabled:cursor-not-allowed"
          />
          {(anexos.length > 0 || lendo || erroAnexo) && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] leading-4" aria-live="polite">
              {lendo && <span className="text-nv-muted">Lendo o arquivo…</span>}
              {anexos.map((anexo) => (
                <span key={anexo.arquivo} className="flex items-center gap-[6px] rounded-[7px] border border-nv-btn-line bg-white px-[9px] py-[5px] font-medium text-nv-btn-ink">
                  {anexo.arquivo} <span className="text-[10px] text-nv-attach">{anexo.tamanho}</span>
                  {anexo.truncado && <span className="text-nv-pend-fg">· só o começo foi lido</span>}
                  <button type="button" onClick={() => setAnexos((atuais) => atuais.filter((a) => a.arquivo !== anexo.arquivo))} aria-label={`Remover ${anexo.arquivo}`} className="cursor-pointer text-nv-muted hover:text-nv-ink"><X size={12} /></button>
                </span>
              ))}
              {erroAnexo && <span role="alert" className="text-nv-pend-fg">{erroAnexo}</span>}
            </div>
          )}
          <div className="flex items-center gap-2">
            <input ref={entrada} type="file" multiple accept=".pdf,.docx,.md,.markdown,.txt,application/pdf" className="hidden" onChange={(e) => { void escolher(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            <button
              type="button"
              onClick={() => entrada.current?.click()}
              disabled={!ativo || lendo}
              title="PDF, Word (.docx), Markdown ou texto. O conteúdo é lido no computador e usado para montar a minuta."
              className="flex flex-1 items-center justify-start gap-[6px] text-[11px] leading-4 font-semibold text-nv-muted enabled:cursor-pointer enabled:hover:text-nv-primary disabled:opacity-60"
            >
              <Paperclip size={15} />
              Anexar
            </button>
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={!podeEnviar}
              aria-label="Enviar mensagem"
              className="rounded-md bg-nv-send p-[7px] text-nv-primary enabled:cursor-pointer enabled:hover:brightness-95 disabled:opacity-60"
            >
              <ArrowUp size={14} />
            </button>
          </div>
        </div>
        {enviando && <p role="status" aria-live="polite" className="text-[11px] leading-4 font-semibold text-nv-primary">Enviando e aguardando o assistente… pode levar até 2 minutos. Não envie de novo.</p>}
        <p className="text-[10px] leading-[14px] text-nv-muted">Revise as informações sugeridas antes de confirmar o contrato.</p>
      </div>
    </section>
  );
}

export function PainelDocumento({ subtitulo, etiqueta, children, rodape }: { subtitulo: string; etiqueta: string; children: ReactNode; rodape?: ReactNode }) {
  return (
    <section className="flex min-h-[640px] w-full shrink-0 flex-col md:min-h-0 md:w-[462px] overflow-hidden rounded-xl border border-nv-line bg-nv-panel">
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
  return <div className="flex min-h-0 w-full flex-1 flex-col gap-[14px] md:flex-row">{children}</div>;
}

export function PaginaEstacao({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 px-[14px] md:h-full md:min-h-[760px] md:px-[26px] pt-[22px] pb-5">{children}</div>;
}
