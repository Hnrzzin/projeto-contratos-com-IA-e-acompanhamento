import { AlertTriangle, ExternalLink } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { erroPadrao, pedir, ErroApi, sessao, useDados } from "../api/backend";
import { BOTAO } from "../componentes/ui";

type Parte = { razaoSocial: string; cnpj?: string; representante?: string };
type Resumo = {
  codigo: string; simulado?: boolean; fonte: "simulada" | "anthropic" | "openrouter" | "local"; titulo: string; programa: string; contratada: Parte; contratante: Parte; valorTotal: string | null;
  pagamentos: { descricao: string; data: string; valor: string }[];
  modulos: { n: number; frente: string; abrangencia: string }[];
  cronograma: { n: number; entrega: string; data: string; validacao: string }[];
  clausulas: { numero: number; titulo: string; itens: number }[];
  camposEmBranco: string[];
};

function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-[6px] rounded-[7px] border border-nv-line bg-white px-[10px] py-[8px]">
      <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">{titulo}</p>
      {children}
    </div>
  );
}
const Par = ({ r, v }: { r: string; v: string }) => (
  <p className="flex gap-2 text-[11px] leading-4"><span className="w-[88px] shrink-0 font-semibold text-nv-muted">{r}</span><span className="text-nv-ink">{v}</span></p>
);

/** Pré-visualização do PDF como ele vai sair (arquivo gerado pelo sistema, carregado com a sessão do ADM). */
function Previa({ codigo }: { codigo: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [incompleto, setIncompleto] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    let criada: string | null = null;
    setUrl(null);
    setErro("");
    setIncompleto(false);
    const t = sessao.token();
    pedir(`/adm/contratos/${encodeURIComponent(codigo)}/pdf-gerado`, { headers: t ? { authorization: `Bearer ${t}` } : {} })
      .then(async (r) => {
        if (!r.ok) throw new ErroApi(r.status, ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? erroPadrao(r.status));
        if (vivo) setIncompleto(r.headers.get("x-fonte-dados") === "local");
        return r.blob();
      })
      .then((b) => { if (vivo) { criada = URL.createObjectURL(b); setUrl(criada); } })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; if (criada) URL.revokeObjectURL(criada); };
  }, [codigo, tentativa]);
  const deNovo = <button type="button" onClick={() => setTentativa((n) => n + 1)} className={BOTAO.contorno}>Tentar de novo</button>;
  if (erro) return <div role="alert" className="flex flex-col items-start gap-2 text-[12px] text-nv-pend-fg"><p>{erro}</p>{deNovo}</div>;
  if (!url) return <p role="status" className="text-[12px] text-nv-muted">Gerando a pré-visualização…</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {incompleto && (
        <div role="alert" className="flex shrink-0 flex-col items-start gap-2 rounded-[7px] bg-nv-pend-bg px-[10px] py-[8px] text-[11px] leading-4 text-nv-pend-fg">
          <p className="inline-flex items-center gap-1 font-semibold"><AlertTriangle size={12} />PDF incompleto: a IA não conseguiu ler os dados</p>
          <p>Saíram só as partes cadastradas e as cláusulas. Não envie para assinatura antes de tentar de novo.</p>
          {deNovo}
        </div>
      )}
      <iframe title={`Pré-visualização do PDF de ${codigo}`} src={`${url}#view=FitH`} className="h-[480px] w-full shrink-0 rounded-[7px] border border-nv-line bg-white" />
      <a href={url} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-[11px] font-semibold text-nv-link hover:underline">
        <ExternalLink size={12} />Abrir em nova aba
      </a>
      <p className="text-[10px] leading-[14px] text-nv-muted">Prévia do arquivo gerado agora a partir das cláusulas aprovadas. É provisório até a geração definitiva de PDF.</p>
    </div>
  );
}

function ResumoContrato({ codigo }: { codigo: string }) {
  const { dados: r, erro } = useDados<Resumo>(`/adm/contratos/${encodeURIComponent(codigo)}/resumo`);
  if (!r) return <p role={erro ? "alert" : "status"} className="text-[12px] text-nv-muted">{erro ? erro.message : "Carregando o resumo… pode levar alguns minutos, não clique de novo."}</p>;
  return (
    <>
      <p className="shrink-0 text-[11px] leading-4 text-nv-muted">{r.fonte === "local" ? "Fonte: local, sem IA. A IA não respondeu; saiu só o que o sistema já tem (partes e cláusulas). O que falta aparece como \"A definir\"." : r.fonte === "anthropic" ? "Dados preparados pela IA (Claude) a partir do pedido e das cláusulas. Confira antes de enviar." : r.fonte === "openrouter" ? "Dados preparados por IA gratuita (OpenRouter), de qualidade menor: confira tudo antes de enviar." : "IA simulada: só entram os dados escritos no pedido; o restante fica \"A definir\" e o PDF sai marcado como simulação."}{r.simulado && r.fonte !== "simulada" ? " A minuta veio do modelo simulado: o PDF sai marcado como simulação." : ""}</p>
      <Cartao titulo="PARTES">
        <Par r="Contratada" v={r.contratada.razaoSocial} />
        <Par r="Contratante" v={r.contratante.razaoSocial} />
        <Par r="Representante" v={r.contratante.representante || "a preencher"} />
      </Cartao>
      <Cartao titulo="OBJETO E VALOR">
        <Par r="Programa" v={r.programa} />
        <Par r="Valor total" v={r.valorTotal ?? "a definir"} />
        {r.pagamentos.map((p) => <Par key={p.descricao} r={p.descricao} v={`${p.valor} · ${p.data}`} />)}
      </Cartao>
      <Cartao titulo={`MÓDULOS E ENTREGAS · ${r.modulos.length}`}>
        {r.cronograma.map((m) => <Par key={m.n} r={`Módulo ${m.n}`} v={`${m.entrega} · ${m.data}`} />)}
      </Cartao>
      <Cartao titulo={`CLÁUSULAS · ${r.clausulas.length}`}>
        {r.clausulas.map((c) => <Par key={c.numero} r={`Cláusula ${c.numero}`} v={`${c.titulo} (${c.itens} ${c.itens === 1 ? "item" : "itens"})`} />)}
      </Cartao>
      {r.camposEmBranco.length > 0 && (
        <div className="flex shrink-0 flex-col gap-1 rounded-[7px] bg-nv-pend-bg px-[10px] py-[8px]">
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-nv-pend-fg"><AlertTriangle size={12} />Campos em branco no PDF</p>
          <p className="text-[11px] leading-4 text-nv-pend-fg">{r.camposEmBranco.join(" · ")}</p>
        </div>
      )}
    </>
  );
}

/** Depois da revisão humana: pré-visualização do PDF e resumo organizado, no lugar dos cartões de cláusula. */
export function PreviaContrato({ codigo }: { codigo: string }) {
  const [aba, setAba] = useState<"previa" | "resumo">("previa");
  const estilo = (ativa: boolean) =>
    `min-w-[150px] cursor-pointer rounded-[8px] px-5 py-[10px] text-[13px] font-semibold ${ativa ? "bg-nv-primary text-white" : "border border-nv-btn-line bg-white text-nv-btn-ink hover:bg-nv-step-off"}`;
  return (
    <>
      <div role="tablist" className="flex shrink-0 justify-center gap-3">
        <button type="button" role="tab" aria-selected={aba === "previa"} className={estilo(aba === "previa")} onClick={() => setAba("previa")}>Pré-visualização</button>
        <button type="button" role="tab" aria-selected={aba === "resumo"} className={estilo(aba === "resumo")} onClick={() => setAba("resumo")}>Resumo</button>
      </div>
      {aba === "previa" ? <Previa codigo={codigo} /> : <ResumoContrato codigo={codigo} />}
    </>
  );
}
