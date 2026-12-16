import { Lock } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  DOMINIOS,
  MENU_BASE,
  MENU_ELABORACAO,
  dominioDaRota,
  type ItemMenu,
} from "../navegacao";
import { BarChart3, Folder, PenLine } from "lucide-react";
import { SeloVisao } from "../componentes/visao";

function Marca() {
  return (
    <Link to="/elaboracao/nova" className="flex w-[180px] shrink-0 items-center gap-[9px]">
      <div className="rounded-[7px] bg-nv-primary px-2 py-[5px] text-[19px] font-bold leading-none text-white">
        N
      </div>
      <div className="flex flex-col gap-px font-bold leading-none">
        <span className="text-[21px] text-white">novale</span>
        <span className="text-[8px] tracking-[1.8px] text-nv-bar-text">CONTRATOS</span>
      </div>
    </Link>
  );
}

function BarraGlobal() {
  const { pathname } = useLocation();
  const atual = dominioDaRota(pathname);
  return (
    <header className="flex h-[68px] shrink-0 items-center gap-5 bg-nv-bar pr-[26px] pl-6">
      <Marca />
      <nav className="flex flex-1 items-center gap-2">
        {DOMINIOS.map(({ id, rotulo, para, icone: Icone }) => (
          <Link
            key={id}
            to={para}
            className={`flex items-center gap-[9px] rounded-lg px-[14px] py-[11px] text-[13px] ${
              id === atual
                ? "bg-nv-bar-active font-semibold text-white"
                : "font-medium text-nv-bar-text hover:bg-nv-bar-chip"
            }`}
          >
            <Icone size={17} />
            {rotulo}
            {id !== "elaboracao" && <SeloVisao escuro />}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-[7px] rounded-[7px] bg-nv-bar-chip px-[10px] py-[7px] text-[11px] font-semibold text-nv-bar-text">
        <Lock size={14} />
        Ambiente interno
      </div>
    </header>
  );
}

function Titulo({ children }: { children: string }) {
  return <p className="text-[10px] font-bold tracking-[1.4px] text-nv-muted">{children}</p>;
}

function ItemLateral({ item, fim }: { item: ItemMenu; fim?: boolean }) {
  const Icone = item.icone;
  const { pathname } = useLocation();
  const naRevisao = item.para === "/elaboracao/em-andamento" && pathname.startsWith("/elaboracao/contrato/");
  return (
    <NavLink
      to={item.para}
      end={fim}
      className={({ isActive: ativoRota }) => {
        const isActive = ativoRota || naRevisao;
        return `flex w-full items-center gap-[9px] rounded-[7px] p-[10px] text-[12px] ${
          item.para === "/elaboracao/nova"
            ? "bg-nv-primary font-semibold text-white"
            : isActive
              ? "bg-nv-tint font-semibold text-nv-primary"
              : "font-medium text-nv-ink hover:bg-nv-tint"
        }`;
      }}
    >
      <Icone size={16} />
      {item.rotulo}
    </NavLink>
  );
}

function ItemDominio({ item, ativo }: { item: ItemMenu; ativo?: boolean }) {
  const Icone = item.icone;
  return ativo ? (
    <div className="flex w-full items-center gap-[9px] rounded-[7px] bg-nv-tint p-[10px] text-[12px] font-semibold text-nv-primary">
      <Icone size={16} />
      {item.rotulo}
    </div>
  ) : (
    <Link
      to={item.para}
      className="flex w-full items-center gap-[9px] rounded-[7px] p-[10px] text-[12px] font-medium text-nv-ink hover:bg-nv-tint"
    >
      <Icone size={16} />
      {item.rotulo}
    </Link>
  );
}

function MenuDominio({ titulo, atual, outras }: { titulo: string; atual: ItemMenu; outras: ItemMenu[] }) {
  return (
    <>
      <div className="flex w-full flex-col gap-2">
        <Titulo>{titulo}</Titulo>
        <ItemDominio item={atual} ativo />
      </div>
      <div className="h-px w-full bg-nv-line" />
      <div className="flex w-full flex-col gap-[6px]">
        <Titulo>OUTRAS ETAPAS</Titulo>
        {outras.map((o) => (
          <ItemDominio key={o.rotulo} item={o} />
        ))}
      </div>
    </>
  );
}

function BarraLateral() {
  const { pathname } = useLocation();
  const dominio = dominioDaRota(pathname);
  return (
    <aside className="flex w-[224px] shrink-0 flex-col gap-[17px] overflow-auto border-r border-nv-line bg-nv-side px-[15px] pt-[26px] pb-[18px]">
      {dominio === "elaboracao" && (
        <>
          <div className="flex w-full flex-col gap-[5px]">
            <Titulo>ELABORAÇÃO</Titulo>
            {MENU_ELABORACAO.map((i) => (
              <ItemLateral key={i.para} item={i} />
            ))}
          </div>
          <div className="h-px w-full bg-nv-line" />
          <div className="flex w-full flex-col gap-[5px]">
            <Titulo>BASE DE ELABORAÇÃO</Titulo>
            {MENU_BASE.map((i) => (
              <ItemLateral key={i.para} item={i} />
            ))}
          </div>
        </>
      )}
      {dominio === "formalizacao" && (
        <MenuDominio
          titulo="FORMALIZAÇÃO"
          atual={{ rotulo: "Fila de assinaturas", para: "/formalizacao", icone: PenLine }}
          outras={[
            { rotulo: "Contratos finalizados", para: "/elaboracao/finalizados", icone: Folder },
            { rotulo: "Gestão operacional", para: "/operacao", icone: BarChart3 },
          ]}
        />
      )}
      {dominio === "operacao" && (
        <MenuDominio
          titulo="GESTÃO OPERACIONAL"
          atual={{ rotulo: "Carteira de contratos", para: "/operacao", icone: BarChart3 }}
          outras={[
            { rotulo: "Contratos finalizados", para: "/elaboracao/finalizados", icone: Folder },
            { rotulo: "Fila de assinaturas", para: "/formalizacao", icone: PenLine },
          ]}
        />
      )}
      <div className="min-h-px flex-1" />
      <div className="h-px w-full bg-nv-line" />
      <div className="flex items-center gap-[10px] p-1">
        <div className="rounded-[7px] bg-nv-tint p-2 text-nv-primary">
          <Lock size={15} />
        </div>
        <div className="flex flex-col gap-[3px] leading-none">
          <span className="text-[12px] font-semibold text-nv-ink">Administrador</span>
          <span className="text-[11px] text-nv-muted">Equipe Novale</span>
        </div>
      </div>
    </aside>
  );
}

export function Shell() {
  return (
    <div className="flex h-full flex-col bg-nv-bg">
      <BarraGlobal />
      <div className="flex min-h-0 flex-1">
        <BarraLateral />
        <main className="flex min-w-0 flex-1 flex-col overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

