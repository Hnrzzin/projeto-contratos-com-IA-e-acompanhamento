import { useRef, useState } from "react";
import { CheckCircle2, Download, Upload } from "lucide-react";
import { DOCUMENTO_EMPRESA } from "../fixtures/perfis";

/** Única tela da empresa contratante, aberta pelo link privado (D-54, D-56, D-68).
 *  Só o documento, o envio do assinado e a confirmação. Sem menu e sem andamento operacional. */
export function Empresa() {
  const entrada = useRef<HTMLInputElement>(null);
  const [recebido, setRecebido] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  const escolher = (arquivo: File | undefined) => {
    setErro("");
    if (!arquivo) return;
    if (arquivo.type !== "application/pdf" && !arquivo.name.toLowerCase().endsWith(".pdf")) return setErro("Envie o arquivo assinado em PDF.");
    if (arquivo.size > 20 * 1024 * 1024) return setErro("O arquivo passa de 20 MB.");
    setRecebido(arquivo.name);
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-nv-bg px-4 py-10">
      <div className="flex w-full max-w-[520px] flex-col gap-5 rounded-[12px] border border-nv-line bg-white p-7">
        <div className="flex flex-col gap-1">
          <p className="text-[10px] font-bold tracking-[1.45px] text-nv-primary">NOVALE CONTRATOS</p>
          <h1 className="text-[24px] leading-[32px] font-semibold text-nv-ink">Documento para assinatura</h1>
        </div>

        {recebido ? (
          <div role="status" className="flex items-start gap-3 rounded-[10px] bg-nv-ok-bg p-4 text-nv-ok-fg">
            <CheckCircle2 size={20} className="mt-px shrink-0" />
            <div className="flex flex-col gap-1">
              <p className="text-[14px] font-semibold">Recebemos o arquivo assinado.</p>
              <p className="text-[12px]">{recebido}</p>
              <p className="text-[12px]">Este link foi encerrado. Não é preciso fazer mais nada.</p>
            </div>
          </div>
        ) : (
          <>
            <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line p-4">
              <p className="text-[12px] font-bold tracking-[1.2px] text-nv-muted">1. BAIXE O DOCUMENTO</p>
              <p className="text-[14px] font-semibold text-nv-ink">{DOCUMENTO_EMPRESA.nome}</p>
              <p className="text-[12px] text-nv-muted">Versão {DOCUMENTO_EMPRESA.versao}</p>
              <button type="button" className="inline-flex w-fit items-center gap-2 rounded-[7px] border border-nv-btn-line px-3 py-2 text-[13px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
                <Download size={15} /> Baixar documento
              </button>
            </section>
            <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line p-4">
              <p className="text-[12px] font-bold tracking-[1.2px] text-nv-muted">2. ENVIE O ARQUIVO ASSINADO</p>
              <p className="text-[12px] text-nv-muted">Somente PDF, até 20 MB.</p>
              <input ref={entrada} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => escolher(e.target.files?.[0])} />
              <button type="button" onClick={() => entrada.current?.click()} className="inline-flex w-fit items-center gap-2 rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110">
                <Upload size={15} /> Enviar arquivo assinado
              </button>
              {erro && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{erro}</p>}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
