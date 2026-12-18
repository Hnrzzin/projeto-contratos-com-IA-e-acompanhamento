import { CalendarCheck, Files, FileUp, Lock, LogOut, Menu, Users, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { chamar, sessao, useDados, FALHA_RECARGA } from "../api/backend";
import { Logo } from "../componentes/Logo";
import { Sino } from "../componentes/Sino";
import { MENU_BASE, MENU_ELABORACAO, type ItemMenu } from "../navegacao";

function Marca() {
  return (
    <Link to="/hoje" aria-label="Novale Contratos, início" className="flex flex-col gap-[7px] px-2">
      <Logo fundo="escuro" altura={30} className="self-start" />
      <span className="text-[11px] font-medium text-nv-side-muted">Contratos</span>
    </Link>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-[3px]" role="group" aria-label={titulo}>
      <div className="flex items-center gap-2 px-2 pb-1">
        <p className="text-[10px] font-bold tracking-[1.4px] text-nv-side-muted" aria-hidden="true">{titulo}</p>
      </div>
      {children}
    </div>
  );
}

function Item({ rotulo, para, icone: Icone, ativo }: { rotulo: string; para: string; icone: LucideIcon; ativo: boolean }) {
  return (
    <Link
      to={para}
      aria-current={ativo ? "page" : undefined}
      className={`flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[9px] text-[13px] ${
        ativo ? "bg-nv-side-active font-semibold text-white" : "font-medium text-nv-side-text hover:bg-nv-side-hover hover:text-white"
      }`}
    >
      <Icone size={16} aria-hidden="true" />
      {rotulo}
    </Link>
  );
}

function Conteudo({ pathname }: { pathname: string }) {
  const ir = useNavigate();
  const sair = () => {
    void chamar("/auth/sair", { metodo: "POST" }).catch(() => undefined);
    sessao.limpar();
    ir("/entrar");
  };
  const naRevisao = pathname.startsWith("/elaboracao/contrato/");
  const ativoElab = (m: ItemMenu) => pathname === m.para || (m.para === "/elaboracao/em-andamento" && naRevisao);
  return (
    <>
      <Marca />
      <Link
        to="/elaboracao/nova"
        className={`flex items-center justify-center gap-2 rounded-[8px] bg-nv-primary px-3 py-[10px] text-[13px] font-semibold text-white hover:brightness-110 ${
          pathname === "/elaboracao/nova" ? "ring-2 ring-white/30" : ""
        }`}
      >
        + Nova elaboração
      </Link>
      <Grupo titulo="GESTÃO">
        <Item rotulo="Hoje" para="/hoje" icone={CalendarCheck} ativo={pathname === "/hoje"} />
        <Item rotulo="Contratos" para="/contratos" icone={Files} ativo={pathname === "/contratos" || (pathname.startsWith("/contratos/") && pathname !== "/contratos/importar")} />
        <Item rotulo="Importar contrato" para="/contratos/importar" icone={FileUp} ativo={pathname === "/contratos/importar"} />
        <Item rotulo="Acompanhamento" para="/acompanhamento" icone={Users} ativo={pathname === "/acompanhamento"} />
      </Grupo>
      <Grupo titulo="ELABORAÇÃO">
        {MENU_ELABORACAO.filter((m) => m.para !== "/elaboracao/nova").map((m) => (
          <Item key={m.para} rotulo={m.rotulo} para={m.para} icone={m.icone} ativo={ativoElab(m)} />
        ))}
      </Grupo>
      <Grupo titulo="BASE DE ELABORAÇÃO">
        {MENU_BASE.map((m) => (
          <Item key={m.para} rotulo={m.rotulo} para={m.para} icone={m.icone} ativo={pathname === m.para} />
        ))}
      </Grupo>
      <div className="min-h-px flex-1" />
      <div className="flex items-center gap-[10px] border-t border-white/10 px-1 pt-4">
        <div className="rounded-[8px] bg-nv-side-active p-2 text-white">
          <Lock size={15} aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-[3px] leading-none">
          <span className="text-[12px] font-semibold text-white">Administrador</span>
          <span className="text-[11px] text-nv-side-muted">Ambiente interno</span>
        </div>
        <button type="button" onClick={sair} className="ml-auto inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[12px] font-semibold text-nv-side-text hover:text-white">
          <LogOut size={14} aria-hidden="true" /> Sair
        </button>
      </div>
    </>
  );
}

/** Menu lateral fixo em telas largas; em telas pequenas vira uma gaveta aberta pelo botão "Menu" (fecha com Esc ou ao navegar). */
export function Shell() {
  const { pathname } = useLocation();
  const [aberto, setAberto] = useState(false);
  const { dados: saude } = useDados<{ ia?: string }>("/health");
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLElement>(null);

  useEffect(() => setAberto(false), [pathname]);
  const [desatualizada, setDesatualizada] = useState(false);
  useEffect(() => setDesatualizada(false), [pathname]);
  useEffect(() => {
    const ouvir = (e: Event) => setDesatualizada((e as CustomEvent<boolean>).detail);
    window.addEventListener(FALHA_RECARGA, ouvir);
    return () => window.removeEventListener(FALHA_RECARGA, ouvir);
  }, []);
  useEffect(() => {
    if (!aberto) return;
    menu.current?.querySelector<HTMLElement>("a")?.focus();
  }, [aberto]);

  return (
    <div className="relative flex h-full flex-col bg-nv-bg lg:flex-row">
      <a href="#conteudo" className="pular-menu">Ir para o conteúdo</a>
      {aberto && <button type="button" aria-label="Fechar menu" tabIndex={-1} onClick={() => setAberto(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
      <nav
        id="menu-lateral"
        ref={menu}
        aria-label="Menu principal"
        onKeyDown={(e) => {
          if (e.key === "Escape" && aberto) {
            setAberto(false);
            botao.current?.focus();
          }
        }}
        className={`${aberto ? "flex" : "hidden"} fixed inset-y-0 left-0 z-50 w-[260px] max-w-[85vw] shrink-0 flex-col gap-5 overflow-auto bg-nv-navy px-3 pt-5 pb-4 lg:static lg:flex lg:w-[244px] lg:max-w-none`}
      >
        <button type="button" aria-label="Fechar menu" onClick={() => { setAberto(false); botao.current?.focus(); }} className="absolute top-3 right-3 rounded-[6px] p-1 text-nv-side-text hover:text-white lg:hidden">
          <X size={18} aria-hidden="true" />
        </button>
        <Conteudo pathname={pathname} />
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="relative z-30 flex shrink-0 items-center justify-between gap-3 border-b border-nv-line bg-nv-bg px-4 py-2 md:px-6">
          <button
            ref={botao}
            type="button"
            aria-expanded={aberto}
            aria-controls="menu-lateral"
            onClick={() => setAberto((v) => !v)}
            className="inline-flex items-center gap-2 rounded-[8px] border border-nv-btn-line bg-white px-3 py-[7px] text-[13px] font-semibold text-nv-ink hover:bg-nv-step-off lg:hidden"
          >
            <Menu size={16} aria-hidden="true" />
            Menu
          </button>
          <Logo fundo="claro" altura={22} className="lg:hidden" />
          <span className="hidden lg:block" />
          <Sino adm />
        </header>
        {saude?.ia === "simulada" && (
          <p role="status" className="shrink-0 bg-nv-pend-bg px-4 py-1 text-[12px] font-semibold text-nv-pend-fg md:px-6">
            IA simulada: minutas e documentos gerados são demonstração e saem marcados como simulação.
          </p>
        )}
        {desatualizada && (
          <p role="alert" className="bg-nv-pend-bg px-4 py-2 text-[12px] text-nv-pend-fg">Não foi possível atualizar os dados: a tela pode estar desatualizada. Recarregue a página.</p>
        )}
        <main id="conteudo" tabIndex={-1} className="flex min-w-0 flex-1 flex-col overflow-auto outline-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
