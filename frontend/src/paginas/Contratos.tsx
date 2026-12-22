import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDados } from "../api/backend";
import { useContratos, type Contrato } from "../api/contratos";
import { Carregando } from "../componentes/estados";
import { AlternarArquivados, Botao, CabecalhoPagina, CelulaPrincipal, LinkAcao, Pagina, Status, Tabela, Texto, type TomStatus } from "../componentes/ui";
import { formatarData } from "../util/prazos";

type EtapaAdm = { contrato: string; etapa: string; prazo: string | null; concluida: boolean; funcionario: string };

/** Estado único para o ADM, a partir da elaboração e da assinatura já existentes (sem regra nova). */
export function estadoGeral(c: Contrato, recebidos: string[] = []): { rotulo: string; tom: TomStatus } {
  if (c.elaboracao === "Arquivada") return { rotulo: "Arquivada", tom: "arquivado" }; // vence a origem e a assinatura
  if (c.origem === "importado") return { rotulo: "Importado (já assinado)", tom: "aprovada" };
  if (c.assinatura === "Assinada" || c.assinatura === "Formalizada") return { rotulo: "Assinada", tom: "aprovada" };
  if (c.assinatura === "Enviada" || c.assinatura === "Parcialmente assinada") return { rotulo: "Enviada para assinatura", tom: "andamento" };
  if (c.elaboracao === "Aprovada internamente" && recebidos.includes(c.codigo)) return { rotulo: AGUARDANDO_CONFIRMACAO, tom: "pendente" };
  if (c.elaboracao === "Aprovada internamente") return { rotulo: "Aprovada, falta enviar", tom: "pendente" };
  if (c.elaboracao === "Aguardando informações") return { rotulo: "Aguardando informações", tom: "pendente" };
  return { rotulo: c.elaboracao === "Em revisão" ? "Em revisão" : "Em elaboração", tom: "andamento" };
}

const AGUARDANDO_CONFIRMACAO = "Assinatura recebida, aguardando confirmação";
const ESTADOS = [AGUARDANDO_CONFIRMACAO, "Importado (já assinado)", "Em elaboração", "Em revisão", "Aguardando informações", "Aprovada, falta enviar", "Enviada para assinatura", "Assinada"];

export function Contratos() {
  const ir = useNavigate();
  const { contratos, erro } = useContratos();
  const { dados: acomp } = useDados<Pick<EtapaAdm, "contrato" | "etapa" | "prazo" | "funcionario">[]>("/adm/proximas-etapas");
  const recebidos = useDados<{ codigos: string[] }>("/adm/assinaturas-recebidas").dados?.codigos;
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState("");
  const [verArquivados, setVerArquivados] = useState(false);

  const proxima = useMemo(() => {
    const mapa = new Map<string, NonNullable<typeof acomp>[number]>();
    for (const e of acomp ?? []) {
      if (!e.prazo) continue;
      const atual = mapa.get(e.contrato);
      if (!atual || e.prazo < (atual.prazo ?? "")) mapa.set(e.contrato, e);
    }
    return mapa;
  }, [acomp]);

  if (!contratos) return <Carregando erro={erro} />;
  const termo = busca.trim().toLowerCase();
  const arquivados = contratos.filter((c) => c.elaboracao === "Arquivada").length;
  const visiveis = contratos.filter((c) => (c.elaboracao === "Arquivada") === verArquivados);
  const lista = visiveis.filter(
    (c) => (!estado || estadoGeral(c, recebidos).rotulo === estado) && (!termo || `${c.codigo} ${c.titulo} ${c.empresa}`.toLowerCase().includes(termo)),
  );

  return (
    <Pagina>
      <CabecalhoPagina
        trilha="GESTÃO  /  CONTRATOS"
        titulo="Contratos"
        subtitulo="Todos os contratos, com o estado e a próxima etapa de cada um."
        acao={<span className="flex flex-wrap gap-2"><Botao variante="secundario" para="/contratos/importar">Importar contrato existente</Botao><Botao para="/elaboracao/nova">Nova elaboração</Botao></span>}
      />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
          Buscar por código, empresa ou título
          <span className="relative">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-nv-muted" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Ex.: CTR-001 ou nome da empresa"
              className="w-full rounded-[7px] border border-nv-btn-line bg-white py-2 pr-3 pl-8 text-[13px] font-normal text-nv-ink"
            />
          </span>
        </label>
        <label className="flex min-w-[200px] flex-col gap-1 text-[12px] font-semibold text-nv-muted">
          Estado
          <select value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[13px] font-normal text-nv-ink">
            <option value="">Todos</option>
            {ESTADOS.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
        </label>
      </div>
      <Tabela
        titulo={verArquivados ? "Contratos arquivados" : "Contratos"}
        vazio={verArquivados ? "Nenhum contrato arquivado com esse filtro." : "Nenhum contrato ainda. Comece por Nova elaboração."}
        contagem={lista.length === visiveis.length ? `${visiveis.length} no total` : `${lista.length} de ${visiveis.length}`}
        linhas={lista}
        aoClicar={(c) => ir(`/contratos/${encodeURIComponent(c.codigo)}`)}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={`${c.codigo} · ${c.empresa}`} /> },
          { rotulo: "ESTADO", largura: 170, celula: (c) => { const e = estadoGeral(c, recebidos); return <Status tom={e.tom}>{e.rotulo}</Status>; } },
          { rotulo: "VIGÊNCIA", largura: 170, celula: (c) => <Texto>{c.vigenciaAte ? (c.vigenciaInicio ? `${formatarData(c.vigenciaInicio)} a ${formatarData(c.vigenciaAte)}` : `até ${formatarData(c.vigenciaAte)}`) : "—"}</Texto> },
          {
            rotulo: "PRÓXIMA ETAPA",
            largura: 210,
            celula: (c) => {
              const e = proxima.get(c.codigo);
              return e ? <Texto>{`${e.etapa} · ${formatarData(e.prazo)} · ${e.funcionario}`}</Texto> : <Texto>—</Texto>;
            },
          },
          { rotulo: "ABRIR", largura: 80, celula: (c) => <LinkAcao para={`/contratos/${encodeURIComponent(c.codigo)}`}>Abrir</LinkAcao> },
        ]}
      />
      <AlternarArquivados total={arquivados} aberto={verArquivados} aoAlternar={() => { setVerArquivados((v) => !v); setEstado(""); }} />
    </Pagina>
  );
}
