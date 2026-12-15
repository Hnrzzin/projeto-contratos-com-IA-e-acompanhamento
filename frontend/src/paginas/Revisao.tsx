import { Check, Paperclip } from "lucide-react";
import { useState } from "react";
import { Estacao, EtapasCiclo, PaginaEstacao, PainelConversa, PainelDocumento, TituloElaboracao } from "../componentes/Estacao";
import { Status } from "../componentes/ui";
import { CLAUSULAS, CONVERSA } from "../fixtures/dados";

// Estado só na memória da página (sem persistência). Parte de "1 de 3 aprovadas", como na referência.
export function Revisao() {
  const [aprovadas, setAprovadas] = useState<string[]>(["01"]);
  const total = CLAUSULAS.length;
  const concluida = aprovadas.length === total;
  const mantidas = aprovadas.filter((n) => n !== "01");

  return (
    <PaginaEstacao>
      <TituloElaboracao trilha={"ELABORAÇÃO  /  CTR-001"} titulo="Contrato de prestação de serviços" status={<Status tom="andamento">Em andamento</Status>} />
      <EtapasCiclo atual={2} />
      <Estacao>
        <PainelConversa placeholder="Escreva uma instrução para o assistente…">
          <div className="flex flex-col gap-[11px] px-[18px] py-[14px]">
            <p className="text-center text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">18 DE JUNHO DE 2026</p>
            {CONVERSA.map((m) => (
              <div key={m.hora} className={`flex w-full ${m.lado === "usuario" ? "justify-end" : ""}`}>
                <div className={`flex w-[500px] max-w-full flex-col gap-[5px] rounded-lg px-3 py-[9px] ${m.lado === "usuario" ? "bg-nv-msg-user" : "bg-nv-msg-ai"}`}>
                  <div className="flex items-center gap-[6px] whitespace-nowrap">
                    <span className={`text-[11px] leading-4 font-semibold ${m.lado === "usuario" ? "text-nv-ink" : "text-nv-primary"}`}>{m.autor}</span>
                    <span className="text-[10px] leading-[14px] font-medium text-nv-muted">{m.hora}</span>
                  </div>
                  <p className="text-[12px] leading-[17px] text-nv-ink">{m.texto}</p>
                  {m.anexo && (
                    <div className="flex w-fit items-center gap-2 rounded-[7px] border border-nv-btn-line bg-white px-[9px] py-[7px]">
                      <Paperclip size={15} className="text-nv-primary" />
                      <span className="text-[11px] leading-[15px] font-medium text-nv-btn-ink">{m.anexo.arquivo}</span>
                      <span className="text-[10px] leading-[14px] text-nv-attach">{m.anexo.tamanho}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {mantidas.map((n) => (
              <div key={n} className="flex w-full items-center gap-2 rounded-md bg-nv-assin-bg px-[10px] py-[7px] text-[11px] leading-4 font-semibold text-nv-assin-fg">
                <Check size={14} />
                Intervenção humana registrada · Cláusula {n} mantida
              </div>
            ))}
            {concluida && (
              <div className="flex w-full items-center gap-2 rounded-md bg-nv-assin-bg px-[10px] py-[7px] text-[11px] leading-4 font-semibold text-nv-assin-fg">
                <Check size={14} />
                Revisão concluída · Todas as cláusulas foram aprovadas.
              </div>
            )}
          </div>
        </PainelConversa>
        <PainelDocumento
          subtitulo="Minuta de trabalho"
          etiqueta="Minuta V1"
          rodape={
            <>
              <div className="h-px shrink-0 bg-nv-line" />
              <div className="flex shrink-0 flex-col gap-[3px] bg-white px-[14px] py-[9px]">
                <p className="text-[11px] leading-4 font-semibold text-nv-ink">{concluida ? "Revisão concluída" : "PDF definitivo bloqueado"}</p>
                <p className="text-[10px] leading-[14px] text-nv-muted">
                  {concluida ? "O PDF definitivo não é gerado nesta demonstração." : "Aprove todas as cláusulas para liberar o documento."}
                </p>
              </div>
            </>
          }
        >
          <p className="shrink-0 text-[10px] leading-[14px] font-bold tracking-[1.3px] whitespace-pre text-nv-primary">{"CTR-001  /  MINUTA V1"}</p>
          <p className="shrink-0 text-[18px] leading-[26px] font-semibold text-nv-ink">Contrato de prestação de serviços</p>
          <p className="shrink-0 text-[11px] leading-4 text-nv-muted">Empresa Exemplo Ltda. · Funcionário Exemplo</p>
          <div className="flex shrink-0 items-center gap-[6px]">
            <p className="flex-1 text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">REVISÃO DE CLÁUSULAS</p>
            <p className="text-[11px] leading-4 font-semibold text-nv-primary">
              {aprovadas.length} de {total} aprovadas
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {CLAUSULAS.map((c) => (
              <div key={c.numero} className={`h-1 flex-1 rounded-sm ${aprovadas.includes(c.numero) ? "bg-nv-primary" : "bg-nv-line"}`} />
            ))}
          </div>
          {CLAUSULAS.map((c) => {
            const ok = aprovadas.includes(c.numero);
            return (
              <div key={c.numero} className="flex shrink-0 flex-col items-start gap-[3px] rounded-[7px] border border-nv-line bg-white px-[10px] py-[7px]">
                <div className="flex w-full items-center gap-2">
                  <p className="flex-1 text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-primary">CLÁUSULA {c.numero}</p>
                  <Status tom={ok ? "aprovada" : "pendente"}>{ok ? "Aprovada" : "Pendente"}</Status>
                </div>
                <p className="text-[12px] leading-[17px] font-semibold text-nv-ink">{c.titulo}</p>
                <p className="text-[11px] leading-4 text-nv-muted">{c.texto}</p>
                {!ok && (
                  <button
                    type="button"
                    onClick={() => setAprovadas((a) => [...a, c.numero])}
                    className="mt-[5px] cursor-pointer rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] leading-[17px] font-semibold text-nv-btn-ink hover:bg-nv-step-off"
                  >
                    Manter cláusula
                  </button>
                )}
              </div>
            );
          })}
        </PainelDocumento>
      </Estacao>
    </PaginaEstacao>
  );
}
