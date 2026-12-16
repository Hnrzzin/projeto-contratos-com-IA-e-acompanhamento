import { BellRing } from "lucide-react";
import { useState } from "react";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Etiqueta } from "../componentes/ui";

type Aviso = { etapaId: string; contrato: string; titulo: string; tipo: "atrasada" | "hoje" | "proxima"; prazo: string; etapaTipo: "interna" | "externa"; cobrar?: boolean; mensagem: string; ultimaCobranca?: string | null };

const COR = { atrasada: "envio", hoje: "roxa", proxima: "neutra" } as const;
const ROTULO = { atrasada: "Atrasada", hoje: "Hoje", proxima: "Próxima" } as const;
const dia = (iso: string) => iso.split("-").reverse().join("/");

/** Avisos de prazo (dias corridos, 3 dias de antecedência). Aparecem quando a pessoa entra; sem e-mail. */
export function Avisos({ adm }: { adm: boolean }) {
  const [versao, setVersao] = useState(0);
  const [falha, setFalha] = useState("");
  const { dados, erro } = useDados<Aviso[]>(adm ? "/adm/avisos" : "/funcionario/avisos", versao);
  const cobrar = async (id: string) => {
    setFalha("");
    try {
      await chamar(`/adm/etapas/${id}/cobranca`, { metodo: "POST" });
      setVersao((v) => v + 1);
    } catch (e) {
      setFalha((e as ErroApi).message);
    }
  };
  return (
    <section aria-label="Avisos" className="overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <header className="flex items-center gap-2 border-b border-nv-line px-[18px] py-[13px]">
        <BellRing size={16} className="text-nv-muted" />
        <h2 className="text-[14px] font-semibold text-nv-ink">Avisos</h2>
        <span className="text-[12px] text-nv-muted">{dados ? `${dados.length} ${dados.length === 1 ? "aviso" : "avisos"}` : ""}</span>
      </header>
      {erro && <p role="alert" className="px-[18px] py-3 text-[12px] text-nv-pend-fg">{erro.message}</p>}
      {falha && <p role="alert" className="px-[18px] py-3 text-[12px] text-nv-rej-fg">{falha}</p>}
      {dados && dados.length === 0 && <p className="px-[18px] py-3 text-[12px] text-nv-muted">Nenhuma etapa atrasada ou perto do prazo.</p>}
      {dados?.map((a) => (
        <div key={a.etapaId} className="flex items-center gap-3 border-t border-nv-line px-[18px] py-[10px] first:border-t-0">
          <Etiqueta cor={COR[a.tipo]}>{ROTULO[a.tipo]}</Etiqueta>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-nv-ink">{`${a.contrato} · ${a.titulo}`}</p>
            <p className="text-[12px] text-nv-muted">{`${a.mensagem} Prazo ${dia(a.prazo)}.${a.ultimaCobranca ? ` Última cobrança em ${new Date(a.ultimaCobranca).toLocaleDateString("pt-BR")}.` : ""}`}</p>
          </div>
          {adm && a.cobrar && (
            <button type="button" onClick={() => void cobrar(a.etapaId)} className="rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] font-semibold text-nv-btn-ink hover:bg-nv-step-off">
              Registrar cobrança
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
