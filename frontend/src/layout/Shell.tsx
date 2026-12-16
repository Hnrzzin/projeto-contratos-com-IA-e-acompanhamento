import { Lock } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { MENU_BASE, MENU_ELABORACAO, type ItemMenu } from "../navegacao";
import { BarChart3, FileSignature, Folder, PenLine, Users } from "lucide-react";
import { SeloVisao } from "../componentes/visao";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

function Marca() {
  return (
    <Link to="/elaboracao/nova" className="flex items-center gap-[10px] px-2">
      <div className="rounded-[8px] bg-nv-primary px-[9px] py-[6px] text-[19px] font-bold leading-none text-white">N</div>
      <div className="flex flex-col gap-[3px] font-bold leading-none">
        <span className="text-[20px] text-white">novale</span>
        <span className="text-[8px] tracking-[1.8px] text-nv-side-text">CONTRATOS</span>
      </div>
    </Link>
  );
}

function Grupo({ titulo, visao, children }: { titulo: string; visao?: boolean; children: ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-[3px]">
      <div className="flex items-center gap-2 px-2 pb-1">
        <p className="text-[10px] font-bold tracking-[1.4px] text-nv-side-muted">{titulo}</p>
        {visao && <SeloVisao escuro />}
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
      <Icone size={16} />
      {rotulo}
    </Link>
  );
}

function BarraLateral() {
  const { pathname, search } = useLocation();
  const aba = new URLSearchParams(search).get("aba");
  const naRevisao = pathname.startsWith("/elaboracao/contrato/");
  const ativoElab = (m: ItemMenu) =>
    m.para === "/elaboracao/nova" ? false : pathname === m.para || (m.para === "/elaboracao/em-andamento" && naRevisao);
  return (
    <aside className="flex w-[244px] shrink-0 flex-col gap-5 overflow-auto bg-nv-navy px-3 pt-5 pb-4">
      <Marca />
      <Link
        to="/elaboracao/nova"
        className={`flex items-center justify-center gap-2 rounded-[8px] bg-nv-primary px-3 py-[10px] text-[13px] font-semibold text-white hover:brightness-110 ${
          pathname === "/elaboracao/nova" ? "ring-2 ring-white/30" : ""
        }`}
      >
        + Nova elaboração
      </Link>
      <Grupo titulo="ELABORAÇÃO">
        {MENU_ELABORACAO.filter((m) => m.para !== "/elaboracao/nova").map((m) => (
          <Item key={m.para} rotulo={m.rotulo} para={m.para} icone={m.icone} ativo={ativoElab(m)} />
        ))}
      </Grupo>
      <Grupo titulo="FORMALIZAÇÃO" visao>
        <Item rotulo="Documentos gerados" para="/formalizacao" icone={FileSignature} ativo={pathname === "/formalizacao" && !aba} />
        <Item rotulo="Em assinatura" para="/formalizacao?aba=assinatura" icone={PenLine} ativo={pathname === "/formalizacao" && aba === "assinatura"} />
        <Item rotulo="Documentos assinados" para="/formalizacao?aba=assinados" icone={Folder} ativo={pathname === "/formalizacao" && aba === "assinados"} />
      </Grupo>
      <Grupo titulo="GESTÃO OPERACIONAL" visao>
        <Item rotulo="Carteira de contratos" para="/operacao" icone={BarChart3} ativo={pathname === "/operacao"} />
        <Item rotulo="Acompanhamento" para="/acompanhamento" icone={Users} ativo={pathname === "/acompanhamento"} />
      </Grupo>
      <Grupo titulo="BASE DE ELABORAÇÃO">
        {MENU_BASE.map((m) => (
          <Item key={m.para} rotulo={m.rotulo} para={m.para} icone={m.icone} ativo={pathname === m.para} />
        ))}
      </Grupo>
      <div className="min-h-px flex-1" />
      <div className="flex items-center gap-[10px] border-t border-white/10 px-1 pt-4">
        <div className="rounded-[8px] bg-nv-side-active p-2 text-white">
          <Lock size={15} />
        </div>
        <div className="flex flex-col gap-[3px] leading-none">
          <span className="text-[12px] font-semibold text-white">Administrador</span>
          <span className="text-[11px] text-nv-side-muted">Ambiente interno</span>
        </div>
      </div>
    </aside>
  );
}

export function Shell() {
  return (
    <div className="flex h-full bg-nv-bg">
      <BarraLateral />
      <main className="flex min-w-0 flex-1 flex-col overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
