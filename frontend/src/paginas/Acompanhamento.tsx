import { useState } from "react";
import { Info } from "lucide-react";
import { CabecalhoPagina, CelulaPrincipal, NotaContexto, Pagina, Status, Tabela, Texto } from "../componentes/ui";
import { ACOMPANHAMENTO, formatarData, HOJE, MODULOS_ACEITE, prioridadeDoPrazo } from "../fixtures/perfis";

const TOM = { Alta: "rejeitada", Média: "pendente", Baixa: "arquivado" } as const;

/** Acompanhamento do ADM: demandas por funcionário, etapa, prazo, prioridade e avisos; aceite manual do módulo (D-72). */
export function Acompanhamento() {
  const [modulos, setModulos] = useState(MODULOS_ACEITE);
  const aceitar = (id: string) => setModulos((l) => l.map((m) => (m.id === id ? { ...m, aceito: true } : m)));
  const atrasada = (p: Date, c: boolean) => !c && p < HOJE;
  return (
    <Pagina>
      <CabecalhoPagina trilha="03  /  ACOMPANHAMENTO" titulo="Acompanhamento" subtitulo="Demandas por funcionário, etapa, prazo e prioridade." />
      <Tabela
        titulo="Demandas"
        contagem={`${ACOMPANHAMENTO.length} etapas`}
        linhas={ACOMPANHAMENTO}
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
        contagem={`${modulos.length} módulos`}
        linhas={modulos}
        colunas={[
          { rotulo: "MÓDULO", celula: (m) => <CelulaPrincipal titulo={m.modulo} codigo={m.contrato} /> },
          { rotulo: "ACEITE", largura: 150, celula: (m) => (m.aceito ? <Status tom="aprovada">Aceito</Status> : <Status tom="pendente">Sem aceite</Status>) },
          {
            rotulo: "AÇÃO",
            largura: 190,
            celula: (m) =>
              m.aceito ? (
                <Texto>Registrado</Texto>
              ) : (
                <button type="button" onClick={() => aceitar(m.id)} className="rounded-[7px] border border-nv-btn-line px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
                  Registrar aceite
                </button>
              ),
          },
        ]}
      />
      <NotaContexto icone={Info} titulo="Aceite manual" texto="O ADM registra o aceite quando a empresa responde por fora do sistema (D-72). Dados fictícios; nada é salvo." />
    </Pagina>
  );
}
