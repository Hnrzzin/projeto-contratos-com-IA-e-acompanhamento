import { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Download, Upload } from "lucide-react";
import { chamar, ErroApi, useDados } from "../api/backend";

/** Única tela da empresa contratante, aberta pelo link privado (D-54, D-56, D-68).
 *  Só o documento, o envio do assinado e a confirmação. Sem menu e sem andamento operacional. */
export function Empresa() {
  const { token = "" } = useParams();
  const caminho = `/empresa/${encodeURIComponent(token)}`;
  const entrada = useRef<HTMLInputElement>(null);
  const [recebido, setRecebido] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const { dados, erro: erroCarga } = useDados<{ documento: { nome: string; versao: number } }>(recebido ? null : caminho);

  const baixar = async () => {
    setErro("");
    try {
      const r = await chamar<{ url: string }>(`${caminho}/documento`, { autenticado: false });
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setErro((e as ErroApi).message);
    }
  };

  const escolher = async (arquivo: File | undefined) => {
    setErro("");
    if (!arquivo) return;
    if (!arquivo.name.toLowerCase().endsWith(".pdf")) return setErro("Envie o arquivo assinado em PDF.");
    if (arquivo.size > 20 * 1024 * 1024) return setErro("O arquivo passa de 20 MB.");
    setOcupado(true);
    try {
      const r = await chamar<{ em: string }>(`${caminho}/assinado`, { metodo: "POST", bruto: arquivo, autenticado: false });
      setRecebido(`${arquivo.name} · recebido em ${new Date(r.em).toLocaleString("pt-BR")}`);
    } catch (e) {
      setErro((e as ErroApi).message);
    } finally {
      setOcupado(false);
    }
  };

  const invalido = erroCarga && !recebido;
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
        ) : invalido ? (
          <p role="alert" className="rounded-[10px] bg-nv-pend-bg p-4 text-[13px] text-nv-pend-fg">
            {erroCarga.status === 404 || erroCarga.status === 410 ? "Este link não está mais disponível. Peça um novo link à Novale." : erroCarga.message}
          </p>
        ) : !dados ? (
          <p className="text-[13px] text-nv-muted">Carregando…</p>
        ) : (
          <>
            <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line p-4">
              <p className="text-[12px] font-bold tracking-[1.2px] text-nv-muted">1. BAIXE O DOCUMENTO</p>
              <p className="text-[14px] font-semibold text-nv-ink">{dados.documento.nome}</p>
              <p className="text-[12px] text-nv-muted">Versão {dados.documento.versao}</p>
              <button type="button" onClick={baixar} className="inline-flex w-fit items-center gap-2 rounded-[7px] border border-nv-btn-line px-3 py-2 text-[13px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
                <Download size={15} /> Baixar documento
              </button>
            </section>
            <section className="flex flex-col gap-3 rounded-[10px] border border-nv-line p-4">
              <p className="text-[12px] font-bold tracking-[1.2px] text-nv-muted">2. ENVIE O ARQUIVO ASSINADO</p>
              <p className="text-[12px] text-nv-muted">Somente PDF, até 20 MB.</p>
              <input ref={entrada} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void escolher(e.target.files?.[0])} />
              <button type="button" disabled={ocupado} onClick={() => entrada.current?.click()} className="inline-flex w-fit items-center gap-2 rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50">
                <Upload size={15} /> {ocupado ? "Enviando…" : "Enviar arquivo assinado"}
              </button>
            </section>
          </>
        )}
        {erro && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{erro}</p>}
      </div>
    </div>
  );
}
