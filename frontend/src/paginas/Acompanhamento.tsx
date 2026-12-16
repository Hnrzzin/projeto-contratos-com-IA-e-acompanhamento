import { useState } from "react";
import { Info } from "lucide-react";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Carregando } from "../componentes/estados";
import { CabecalhoPagina, CelulaPrincipal, NotaContexto, Pagina, Status, Tabela, Texto } from "../componentes/ui";
import { atrasada, formatarData, prioridadeDoPrazo } from "../fixtures/perfis";
import { Avisos } from "./Avisos";

const TOM = { Alta: "rejeitada", Média: "pendente", Baixa: "arquivado" } as const;
type Etapa = { id: string; contrato: string; modulo: string; etapa: string; prazo: string | null; concluida: boolean; funcionario: string };
type Modulo = { id: string; contrato: string; modulo: string; aceito: boolean };

const Botao2 = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <button type="button" onClick={onClick} className="rounded-[7px] border border-nv-btn-line px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
    {children}
  </button>
);

/** Acompanhamento do ADM: demandas, aceite manual do módulo (D-72). O link da empresa agora é gerado nos detalhes de cada contrato. */
export function Acompanhamento() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<{ etapas: Etapa[]; modulos: Modulo[] }>("/adm/acompanhamento", versao);
  const [falha, setFalha] = useState("");
  if (!dados) return <Carregando erro={erro?.message ?? null} />;

  const tentar = async (f: () => Promise<void>) => {
    setFalha("");
    try {
      await f();
    } catch (e) {
      setFalha((e as ErroApi).message);
    }
  };
  const aceitar = (id: string) => tentar(async () => { await chamar(`/adm/modulos/${id}/aceite`, { metodo: "POST" }); setVersao((v) => v + 1); });

  return (
    <Pagina>
      <CabecalhoPagina trilha="03  /  ACOMPANHAMENTO" titulo="Acompanhamento" subtitulo="Demandas por funcionário, etapa, prazo e prioridade." />
      {falha && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[12px] text-nv-rej-fg">{falha}</p>}
      <Avisos adm />
      <Tabela
        titulo="Demandas"
        contagem={`${dados.etapas.length} etapas`}
        linhas={dados.etapas}
        colunas={[
          { rotulo: "ETAPA", celula: (l) => <CelulaPrincipal titulo={l.etapa} codigo={`${l.contrato} · ${l.modulo}`} /> },
          { rotulo: "FUNCIONÁRIO", largura: 160, celula: (l) => <Texto>{l.funcionario}</Texto> },
          { rotulo: "PRAZO", largura: 100, celula: (l) => <Texto>{formatarData(l.prazo)}</Texto> },
          { rotulo: "PRIORIDADE", largura: 100, celula: (l) => (l.concluida ? <Texto>—</Texto> : <Status tom={TOM[prioridadeDoPrazo(l.prazo)]}>{prioridadeDoPrazo(l.prazo)}</Status>) },
          { rotulo: "AVISO", largura: 130, celula: (l) => (l.concluida ? <Status tom="aprovada">Concluída</Status> : atrasada(l.prazo, l.concluida) ? <Status tom="rejeitada">Atrasada</Status> : <Texto>—</Texto>) },
        ]}
      />
      <Tabela
        titulo="Aceite dos módulos"
        contagem={`${dados.modulos.length} módulos`}
        linhas={dados.modulos}
        colunas={[
          { rotulo: "MÓDULO", celula: (m) => <CelulaPrincipal titulo={m.modulo} codigo={m.contrato} /> },
          { rotulo: "ACEITE", largura: 150, celula: (m) => (m.aceito ? <Status tom="aprovada">Aceito</Status> : <Status tom="pendente">Sem aceite</Status>) },
          { rotulo: "AÇÃO", largura: 190, celula: (m) => (m.aceito ? <Texto>Registrado</Texto> : <Botao2 onClick={() => void aceitar(m.id)}>Registrar aceite</Botao2>) },
        ]}
      />
      <NotaContexto icone={Info} titulo="Aceite manual" texto="O ADM registra o aceite quando a empresa responde por fora do sistema (D-72)." />
    </Pagina>
  );
}
