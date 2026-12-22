import { Bell, CalendarClock, Clock, CalendarX, FileCheck, Megaphone, TriangleAlert, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { GRAVOU, chamar } from "../api/backend";

// Sino de avisos: reaproveita GET /adm/avisos e GET /funcionario/avisos (calculados na hora).
// Atualiza ao abrir a página (mudança de rota), a cada 60 s e quando a janela volta ao foco. Sem WebSocket, sem lido/não lido.
export type AvisoSino = {
  etapaId: string;
  contrato: string;
  titulo: string;
  tipo: "atrasada" | "hoje" | "proxima";
  dias: number;
  prazo: string;
  etapaTipo: "interna" | "externa";
  cobrar?: boolean;
  responsavel?: string | null;
  ultimaCobranca?: string | null;
  mensagem: string;
};

/** Item do sino: o aviso de prazo mais o de assinatura recebida (só ADM; não entra na tela "Hoje"). */
type ItemSino = Omit<AvisoSino, "tipo"> & { tipo: AvisoSino["tipo"] | "assinatura" | "vigencia" };

const MAXIMO = 8;
const INTERVALO_MS = 60_000;

const VISUAL: Record<ItemSino["tipo"], { icone: LucideIcon; rotulo: string; classe: string }> = {
  vigencia: { icone: CalendarX, rotulo: "Fim de vigência", classe: "bg-nv-pend-bg text-nv-pend-fg" },
  assinatura: { icone: FileCheck, rotulo: "Assinatura recebida", classe: "bg-nv-ok-bg text-nv-ok-fg" },
  atrasada: { icone: TriangleAlert, rotulo: "Atrasada", classe: "bg-nv-rej-bg text-nv-rej-fg" },
  hoje: { icone: Clock, rotulo: "Vence hoje", classe: "bg-nv-pend-bg text-nv-pend-fg" },
  proxima: { icone: CalendarClock, rotulo: "Em breve", classe: "bg-nv-arq-bg text-nv-arq-fg" },
};

export const textoContagem = (n: number) => (n === 1 ? "1 aviso pendente" : `${n} avisos pendentes`);
export const rotuloBolinha = (n: number) => (n > 99 ? "99+" : String(n));

/** Atrasadas, vencem hoje, faltam N dias; dentro de cada grupo, pelo prazo mais próximo. */
export function ordenarAvisos<T extends ItemSino>(lista: T[]): T[] {
  const ordem = { assinatura: -1, vigencia: -1, atrasada: 0, hoje: 1, proxima: 2 } as const;
  return [...lista].sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.prazo.localeCompare(b.prazo));
}

export function Sino({ adm }: { adm: boolean }) {
  const [avisos, setAvisos] = useState<ItemSino[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const ir = useNavigate();
  const rota = adm ? "/adm/avisos" : "/funcionario/avisos";

  const carregar = useCallback(() => {
    // Só o ADM recebe o aviso de assinatura; se esse pedido falhar, os avisos de prazo continuam valendo.
    const assinaturas = adm
      ? chamar<{ contrato: string; titulo: string; mensagem: string }[]>("/adm/avisos-assinatura").catch(() => [])
      : Promise.resolve([]);
    const vigencias = adm
      ? chamar<{ contrato: string; titulo: string; mensagem: string }[]>("/adm/avisos-vigencia").catch(() => [])
      : Promise.resolve([]);
    Promise.all([chamar<AvisoSino[]>(rota), assinaturas, vigencias])
      .then(([d, ass, vig]) => {
        const deVigencia: ItemSino[] = vig.map((a) => ({ etapaId: `vigencia-${a.contrato}`, contrato: a.contrato, titulo: a.titulo, tipo: "vigencia", dias: 0, prazo: "", etapaTipo: "externa", mensagem: a.mensagem }));
        const deAssinatura: ItemSino[] = ass.map((a) => ({ etapaId: `assinatura-${a.contrato}`, contrato: a.contrato, titulo: a.titulo, tipo: "assinatura", dias: 0, prazo: "", etapaTipo: "externa", mensagem: a.mensagem }));
        setAvisos(ordenarAvisos([...deAssinatura, ...deVigencia, ...d]));
        setFalhou(false);
      })
      .catch(() => setFalhou(true));
  }, [rota, adm]);

  useEffect(() => {
    carregar();
  }, [carregar, pathname]);
  useEffect(() => {
    const t = setInterval(carregar, INTERVALO_MS);
    const foco = () => carregar();
    const visivel = () => document.visibilityState === "visible" && carregar();
    window.addEventListener("focus", foco);
    window.addEventListener(GRAVOU, foco);
    document.addEventListener("visibilitychange", visivel);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", foco);
      window.removeEventListener(GRAVOU, foco);
      document.removeEventListener("visibilitychange", visivel);
    };
  }, [carregar]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const total = avisos?.length ?? 0;
  const fechar = (devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) botao.current?.focus();
  };
  const abrirItem = (a: ItemSino) => {
    fechar(false);
    if (a.tipo === "assinatura" || a.tipo === "vigencia") return ir(`/contratos/${encodeURIComponent(a.contrato)}`);
    ir(adm ? `/contratos/${encodeURIComponent(a.contrato)}?etapa=${encodeURIComponent(a.etapaId)}` : `/funcionario/etapa/${encodeURIComponent(a.etapaId)}`);
  };
  const verTodos = () => {
    fechar(false);
    ir(adm ? "/hoje" : "/funcionario");
  };

  return (
    <div
      ref={raiz}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && aberto) {
          e.stopPropagation();
          fechar(true);
        }
      }}
    >
      <button
        ref={botao}
        type="button"
        data-testid="sino"
        aria-label={avisos ? textoContagem(total) : "Avisos"}
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-controls="painel-avisos"
        onClick={() => setAberto((v) => !v)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-nv-btn-line bg-white text-nv-ink hover:bg-nv-step-off focus-visible:outline-2 focus-visible:outline-nv-primary"
      >
        <Bell size={18} aria-hidden="true" />
        {total > 0 && (
          <span data-testid="sino-bolinha" aria-hidden="true" className="absolute -top-[6px] -right-[6px] flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-[5px] text-[10px] leading-none font-bold text-white">
            {rotuloBolinha(total)}
          </span>
        )}
      </button>
      {aberto && (
        <div id="painel-avisos" role="region" aria-label="Avisos pendentes" className="absolute right-0 z-40 mt-2 w-[380px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[10px] border border-nv-line bg-white shadow-lg">
          <p className="border-b border-nv-line px-[14px] py-[10px] text-[13px] font-semibold text-nv-ink">{avisos ? textoContagem(total) : "Avisos"}</p>
          {falhou && <p role="alert" className="px-[14px] py-3 text-[12px] text-nv-rej-fg">Não foi possível atualizar os avisos.</p>}
          {avisos && total === 0 && !falhou && <p className="px-[14px] py-3 text-[12px] text-nv-muted">Nenhuma etapa atrasada ou perto do prazo.</p>}
          {avisos && total > 0 && (
            <ul className="m-0 list-none p-0">
              {avisos.slice(0, MAXIMO).map((a, i, vistos) => {
                const v = VISUAL[a.tipo];
                const Icone = v.icone;
                // Cabeçalho do grupo quando o tipo muda (a lista já vem ordenada por tipo): "Atrasada · 3".
                const novoGrupo = i === 0 || vistos[i - 1]!.tipo !== a.tipo;
                return (
                  <li key={a.etapaId} className="border-b border-nv-line last:border-b-0">
                    {novoGrupo && (
                      <p className="bg-nv-step-off px-[14px] py-[5px] text-[11px] font-bold tracking-[0.04em] text-nv-muted uppercase">
                        {v.rotulo} · {avisos.filter((x) => x.tipo === a.tipo).length}
                      </p>
                    )}
                    <button type="button" onClick={() => abrirItem(a)} className="flex w-full flex-col gap-[3px] px-[14px] py-[10px] text-left hover:bg-nv-step-off focus-visible:bg-nv-step-off focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-nv-primary">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-bold text-nv-ink">{a.contrato}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold ${v.classe}`}>
                          <Icone size={12} aria-hidden="true" />
                          {v.rotulo}
                        </span>
                        {adm && a.cobrar && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-nv-envio-bg px-2 py-[2px] text-[11px] font-semibold text-nv-envio-fg">
                            <Megaphone size={12} aria-hidden="true" />
                            Cobrança
                          </span>
                        )}
                      </span>
                      <span className="text-[12px] font-semibold text-nv-ink">{a.titulo}</span>
                      <span className="text-[12px] text-nv-muted">{a.mensagem}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {avisos && total > 0 && (
            <button type="button" onClick={verTodos} className="w-full border-t border-nv-line px-[14px] py-[10px] text-left text-[12px] font-semibold text-nv-link hover:bg-nv-step-off focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-nv-primary">
              {total > MAXIMO ? `Ver todos (${total})` : "Ver todos"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
