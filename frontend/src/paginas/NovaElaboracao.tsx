import { FileText } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type AnexoLido } from "../api/contratos";
import { Estacao, PaginaEstacao, PainelConversa, PainelDocumento, TituloElaboracao } from "../componentes/Estacao";
import { Botao, Etiqueta } from "../componentes/ui";

export function NovaElaboracao() {
  const navegar = useNavigate();
  const [erro, setErro] = useState<string | null>(null);
  const criar = async (mensagem: string, anexo?: AnexoLido) => {
    setErro(null);
    try {
      const c = await api.criar(mensagem, anexo);
      navegar(`/elaboracao/contrato/${c.codigo}`);
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <PaginaEstacao>
      <TituloElaboracao trilha={"ELABORAÇÃO  /  NOVA"} titulo="Nova elaboração" status={<Etiqueta>Rascunho não iniciado</Etiqueta>} />
      <Estacao>
        <PainelConversa placeholder="Descreva o contrato que você precisa…" onEnviar={criar}>
          <div className="flex flex-1 flex-col justify-center gap-[14px] px-[18px] py-[22px]">
            <div className="flex flex-col items-start gap-[10px] rounded-[10px] border border-nv-line bg-nv-panel px-[18px] py-[17px]">
              <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-primary">COMECE PELA CONVERSA</p>
              <p className="text-[25px] leading-9 font-semibold text-nv-ink">Vamos elaborar um contrato?</p>
              <p className="text-[13px] leading-[19px] text-nv-muted">
                Descreva o que você precisa ou anexe um documento (PDF, Word ou Markdown) para começar. Vou ajudar a organizar as informações e preparar uma minuta para você revisar.
              </p>
              <Botao para="/elaboracao/contrato/CTR-001">Ver elaboração de exemplo →</Botao>
              {erro && <p role="alert" className="text-[12px] leading-[17px] text-nv-pend-fg">{erro}</p>}
            </div>
            <div className="flex flex-col gap-[5px] px-1 py-px text-[12px] leading-[17px]">
              <p className="font-semibold text-nv-ink">O que vale informar</p>
              <p className="text-nv-muted">Partes envolvidas, objeto, vigência e valores.</p>
              <p className="mt-1 text-nv-muted">Atenção: a primeira minuta pode ser feita por um serviço de IA externo, que recebe a sua mensagem e o texto do anexo. Use apenas dados fictícios ou anonimizados.</p>
            </div>
          </div>
        </PainelConversa>
        <PainelDocumento subtitulo="Prévia da elaboração" etiqueta="Sem versão">
          <div className="flex flex-1 flex-col justify-center">
            <div className="flex flex-col items-center gap-[10px] rounded-[9px] border border-nv-line bg-white px-[18px] py-5">
              <div className="rounded-[9px] bg-nv-tint p-[11px] text-nv-primary">
                <FileText size={22} />
              </div>
              <p className="text-[17px] leading-6 font-semibold text-nv-ink">Nenhuma minuta ainda</p>
              <p className="text-center text-[12px] leading-[17px] text-nv-muted">O contrato aparecerá aqui à medida que você avançar na conversa.</p>
            </div>
          </div>
        </PainelDocumento>
      </Estacao>
    </PaginaEstacao>
  );
}
