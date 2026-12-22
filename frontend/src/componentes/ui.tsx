import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type BotaoProps = {
  children: ReactNode;
  variante?: "primario" | "secundario";
  para?: string;
  onClick?: () => void;
  desabilitado?: boolean;
  className?: string;
};

/** Estilos de botão em um só lugar (V6). Textos iguais aos que estavam espalhados; mudar aqui muda a tela toda. */
export const BOTAO = {
  cheio: "rounded-[7px] bg-nv-primary px-3 py-2 text-[13px] font-semibold text-white hover:brightness-110",
  contorno: "rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off",
  contornoIcone: "inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off",
  contornoIconeOff: "inline-flex items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off disabled:opacity-50",
  perigo: "rounded-[7px] bg-nv-rej-fg px-3 py-2 text-[12px] font-semibold text-white",
  link: "text-[12px] font-semibold text-nv-link",
  linkPequeno: "text-[11px] font-semibold text-nv-link hover:underline",
  linkPerigo: "text-[12px] font-semibold text-nv-rej-fg",
} as const;

export function Botao({ children, variante = "primario", para, onClick, desabilitado, className = "" }: BotaoProps) {
  const base = "inline-flex shrink-0 items-center rounded-[7px] px-3 py-2 text-[12px] font-semibold leading-[17px] whitespace-nowrap";
  const estilo =
    variante === "primario"
      ? "bg-nv-primary text-white hover:brightness-110"
      : "border border-nv-btn-line bg-white text-nv-btn-ink hover:bg-nv-step-off";
  const off = desabilitado ? "cursor-not-allowed opacity-50" : "cursor-pointer";
  const cls = `${base} ${estilo} ${off} ${className}`;
  if (para && !desabilitado) {
    return (
      <Link to={para} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick} disabled={desabilitado}>
      {children}
    </button>
  );
}

const TONS = {
  pendente: "bg-nv-pend-bg text-nv-pend-fg",
  aprovada: "bg-nv-ok-bg text-nv-ok-fg",
  andamento: "bg-nv-prog-bg text-nv-primary",
  rejeitada: "bg-nv-rej-bg text-nv-rej-fg",
  arquivado: "bg-nv-arq-bg text-nv-arq-fg",
} as const;

export type TomStatus = keyof typeof TONS;

/** Status com ponto (Pendente, Aprovada, Em andamento, Finalizado, Arquivado). */
export function Status({ tom, children }: { tom: TomStatus; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-[5px] rounded-[20px] px-2 py-1 text-[10px] leading-[14px] font-semibold whitespace-nowrap ${TONS[tom]}`}>
      <span className="size-[5px] rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Etiqueta retangular (A enviar, Assinado, Vigente, Minuta V1...). */
export function Etiqueta({ cor = "neutra", children }: { cor?: "neutra" | "roxa" | "envio" | "assinado"; children: ReactNode }) {
  const cores = {
    neutra: "bg-nv-chip text-nv-muted",
    roxa: "bg-nv-tint text-nv-primary",
    envio: "bg-nv-envio-bg text-nv-envio-fg",
    assinado: "bg-nv-assin-bg text-nv-assin-fg",
  };
  return (
    <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-1 text-[11px] leading-4 font-semibold whitespace-nowrap ${cores[cor]}`}>
      {children}
    </span>
  );
}

/** Arquivados ficam fora das listas; este link discreto mostra e esconde. Nada é excluído. */
export function AlternarArquivados({ total, aberto, aoAlternar }: { total: number; aberto: boolean; aoAlternar: () => void }) {
  if (!total && !aberto) return null;
  return (
    <button type="button" onClick={aoAlternar} className="w-fit cursor-pointer self-end text-[11px] font-semibold text-nv-muted hover:text-nv-primary hover:underline">
      {aberto ? "Voltar aos contratos ativos" : `Ver arquivados (${total})`}
    </button>
  );
}

export function CabecalhoPagina({ trilha, titulo, subtitulo, acao }: { trilha: string; titulo: string; subtitulo: string; acao?: ReactNode }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-[5px]">
        <p className="text-[10px] leading-[14px] font-bold tracking-[1.45px] whitespace-pre-wrap text-nv-primary">{trilha}</p>
        <h1 className="text-[26px] leading-[36px] font-semibold text-nv-ink md:text-[34px] md:leading-[49px]">{titulo}</h1>
        <p className="text-[14px] leading-5 text-nv-muted">{subtitulo}</p>
      </div>
      {acao}
    </div>
  );
}

export function Pagina({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5 px-4 pt-5 pb-6 md:px-[34px] md:pt-[31px] md:pb-[22px]">{children}</div>;
}

export type Coluna<T> = { rotulo: string; largura?: number; celula: (linha: T) => ReactNode };

/** `vazio`: frase do estado vazio (diga o que fazer, não só "nada"); sem ela vale o texto genérico. */
export function Tabela<T>({ titulo, contagem, colunas, linhas, aoClicar, vazio }: { titulo: string; contagem: string; colunas: Coluna<T>[]; linhas: T[]; aoClicar?: (linha: T) => void; vazio?: string }) {
  const estiloColuna = (c: Coluna<T>) => (c.largura ? { width: c.largura, flexShrink: 0 } : { flex: "1 0 0", minWidth: 200 });
  return (
    <section className="flex w-full flex-col overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <div className="flex items-center gap-2 px-[18px] py-[14px]">
        <h2 className="flex-1 text-[16px] leading-[23px] font-semibold text-nv-ink">{titulo}</h2>
        <Etiqueta>{contagem}</Etiqueta>
      </div>
      <div className="h-px bg-nv-line" />
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Tabela: ${titulo}`}>
      <div className="min-w-[720px]">
      <div className="flex items-center gap-3 bg-nv-thead px-[18px] py-[9px]">
        {colunas.map((c) => (
          <div key={c.rotulo} style={estiloColuna(c)} className="text-[10px] leading-[14px] font-bold tracking-[1.45px] text-nv-muted">
            {c.rotulo}
          </div>
        ))}
      </div>
      {linhas.map((linha, i) => (
        <div
          key={i}
          onClick={aoClicar ? () => aoClicar(linha) : undefined}
          tabIndex={aoClicar ? 0 : undefined}
          onKeyDown={aoClicar ? (e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); aoClicar(linha); } } : undefined}
          className={`flex min-h-[62px] items-center gap-3 border-t border-nv-line px-[18px] py-[15px] ${aoClicar ? "cursor-pointer hover:bg-nv-panel" : ""}`}
        >
          {colunas.map((c) => (
            <div key={c.rotulo} style={estiloColuna(c)} className="min-w-0">
              {c.celula(linha)}
            </div>
          ))}
        </div>
      ))}
      {linhas.length === 0 && <p className="border-t border-nv-line px-[18px] py-4 text-[13px] text-nv-muted">{vazio ?? "Nenhum registro para mostrar."}</p>}
      </div>
      </div>
    </section>
  );
}

export function CelulaPrincipal({ titulo, codigo }: { titulo: string; codigo?: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <span className="text-[13px] leading-[19px] font-semibold text-nv-ink">{titulo}</span>
      {codigo && <span className="text-[11px] leading-4 text-nv-muted">{codigo}</span>}
    </div>
  );
}

export function Texto({ children }: { children: ReactNode }) {
  return <span className="text-[12px] leading-[17px] font-medium text-nv-muted">{children}</span>;
}

export function LinkAcao({ para, children }: { para: string; children: ReactNode }) {
  return (
    <Link to={para} className="inline-flex items-center gap-[5px] py-[6px] text-[12px] leading-[17px] font-semibold text-nv-primary">
      {children}
      <ArrowRight size={13} />
    </Link>
  );
}

export function NotaContexto({ icone: Icone, titulo, texto, acao }: { icone: LucideIcon; titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <section className="flex w-full items-center gap-[14px] rounded-[10px] border border-nv-line bg-white px-[18px] py-[14px]">
      <div className="rounded-lg bg-nv-tint p-[10px] text-nv-primary">
        <Icone size={17} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <p className="text-[13px] leading-[19px] font-semibold text-nv-ink">{titulo}</p>
        <p className="text-[12px] leading-[17px] text-nv-muted">{texto}</p>
      </div>
      {acao}
    </section>
  );
}

export function Destaque({
  icone: Icone,
  sobretitulo,
  titulo,
  texto,
  acao,
  indicadores,
}: {
  icone: LucideIcon;
  sobretitulo: string;
  titulo: string;
  texto: string;
  acao?: ReactNode;
  indicadores?: { valor: string; rotulo: string }[];
}) {
  return (
    <section className="flex w-full items-center gap-5 rounded-xl bg-nv-hero px-6 py-[19px]">
      <div className="rounded-[9px] bg-nv-hero-icon p-3 text-white">
        <Icone size={22} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[10px] leading-[14px] font-bold tracking-[1.45px] whitespace-pre text-nv-hero-sub">{sobretitulo}</p>
        <p className="text-[21px] leading-[30px] font-semibold text-white">{titulo}</p>
        <p className="text-[13px] leading-[19px] text-nv-hero-sub">{texto}</p>
      </div>
      {indicadores && (
        <div className="flex items-center gap-[10px]">
          {indicadores.map((i) => (
            <div key={i.rotulo} className="flex flex-col gap-[3px] rounded-lg bg-nv-hero-stat px-[14px] py-2">
              <span className="text-[20px] leading-[29px] font-semibold text-white">{i.valor}</span>
              <span className="text-[11px] leading-4 font-medium text-nv-hero-sub">{i.rotulo}</span>
            </div>
          ))}
        </div>
      )}
      {acao}
    </section>
  );
}
