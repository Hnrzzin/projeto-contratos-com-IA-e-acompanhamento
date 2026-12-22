import { Check } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { api, useContrato, type Clausula, type Contrato as ContratoT } from "../api/contratos";
import { Carregando, ChipAssinatura, ChipElaboracao } from "../componentes/estados";
import { Estacao, PaginaEstacao, PainelConversa, PainelDocumento, TituloElaboracao } from "../componentes/Estacao";
import { confirmar } from "../componentes/dialogo";
import { TextoMensagem } from "../componentes/TextoMensagem";
import { Botao, Etiqueta, Status, type TomStatus } from "../componentes/ui";
import { PreviaContrato } from "./PreviaContrato";

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[11px] leading-4">
      <span className="w-[110px] shrink-0 font-semibold text-nv-muted">{rotulo}</span>
      {children}
    </div>
  );
}

function Situacao({ c, compacta }: { c: ContratoT; compacta?: boolean }) {
  if (compacta)
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-[7px] border border-nv-line bg-white px-[10px] py-[5px] text-[11px] leading-4">
        <span className="flex items-center gap-[6px]"><span className="font-semibold text-nv-muted">Elaboração</span><ChipElaboracao c={c} /></span>
        {c.assinatura && <span className="flex items-center gap-[6px]"><span className="font-semibold text-nv-muted">Assinatura</span><ChipAssinatura c={c} /></span>}
        {c.vigencia && <span className="flex items-center gap-[6px]"><span className="font-semibold text-nv-muted">Vigência</span><Etiqueta cor="assinado">{c.vigencia}</Etiqueta></span>}
        {c.operacao && <span className="flex items-center gap-[6px]"><span className="font-semibold text-nv-muted">Operação</span><Etiqueta cor="roxa">{c.operacao}</Etiqueta></span>}
      </div>
    );
  return (
    <div className="flex shrink-0 flex-col gap-[5px] rounded-[7px] border border-nv-line bg-white px-[10px] py-2">
      <p className="text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">SITUAÇÃO DO CONTRATO</p>
      <Linha rotulo="Elaboração">
        <ChipElaboracao c={c} />
      </Linha>
      {c.assinatura && (
        <Linha rotulo="Assinatura">
          <ChipAssinatura c={c} />
        </Linha>
      )}
      {c.vigencia && (
        <Linha rotulo="Vigência">
          <Etiqueta cor="assinado">{c.vigencia}</Etiqueta>
        </Linha>
      )}
      {c.operacao && (
        <Linha rotulo="Operação">
          <Etiqueta cor="roxa">{c.operacao}</Etiqueta>
        </Linha>
      )}
    </div>
  );
}

/** Aviso sem bloquear: lista as cláusulas com "[a definir]" e deixa continuar. */
async function confirmarADefinir(c: ContratoT): Promise<boolean> {
  const pendentes = c.clausulas.filter((x) => /\[\s*a definir\s*\]/i.test(`${x.titulo} ${x.texto}`));
  return pendentes.length === 0 || confirmar({
    titulo: "Ainda há informações a definir",
    texto: "Estas cláusulas ainda têm \"[a definir]\". Você pode continuar assim mesmo ou voltar e preencher.",
    itens: pendentes.map((x) => `Cláusula ${x.numero} · ${x.titulo}`),
    sim: "Continuar mesmo assim",
    nao: "Voltar",
  });
}

function Acoes({ c, executar }: { c: ContratoT; executar: (f: () => Promise<ContratoT>) => Promise<unknown> }) {
  if (c.elaboracao === "Arquivada") return <p className="text-[11px] leading-4 text-nv-muted">Contrato arquivado: o registro fica preservado e não avança.</p>;
  const pendentes = c.clausulas.filter((x) => x.estado !== "Aprovada").length;
  switch (c.etapa) {
    case "contexto":
      return (
        <div className="flex items-center gap-3">
          <Botao onClick={() => void confirmarADefinir(c).then((ok) => ok && executar(() => api.avancarEtapa(c.codigo, c.etapa)))}>Avançar para revisão humana</Botao>
          <p className="text-[10px] leading-[14px] text-nv-muted">Continue a conversa ou avance quando a minuta estiver clara.</p>
        </div>
      );
    case "revisao":
      return (
        <div className="flex items-center gap-3">
          <Botao desabilitado={pendentes > 0} onClick={() => void confirmarADefinir(c).then((ok) => ok && executar(() => api.avancarEtapa(c.codigo, c.etapa)))}>
            Enviar para formalização
          </Botao>
          <p className="text-[10px] leading-[14px] text-nv-muted">
            {pendentes > 0 ? `Aprove todas as cláusulas para liberar (${pendentes} pendente${pendentes > 1 ? "s" : ""}).` : "Todas as cláusulas aprovadas."}
          </p>
        </div>
      );
    case "formalizacao": {
      const assinado = c.assinatura === "Assinada" || c.assinatura === "Formalizada";
      return (
        <div className="flex items-center gap-3">
          {assinado ? (
            <Botao onClick={() => void confirmarADefinir(c).then((ok) => ok && executar(() => api.avancarEtapa(c.codigo, c.etapa)))}>Avançar para gestão operacional</Botao>
          ) : (
            <Botao para={`/contratos/${c.codigo}`}>Abrir envio e assinatura</Botao>
          )}
          <p className="text-[10px] leading-[14px] text-nv-muted">
            {assinado ? "Assinatura concluída." : "Baixar o PDF, gerar o link da empresa e receber o assinado é feito nos detalhes do contrato."}
          </p>
        </div>
      );
    }
    case "gestao":
      return (
        <div className="flex items-center gap-3">
          {c.operacao === "Concluída" ? (
            <p className="flex items-center gap-1 text-[11px] leading-4 font-semibold text-nv-ok-fg">
              <Check size={14} /> Contrato percorreu todas as etapas.
            </p>
          ) : (
            <Botao onClick={() => void executar(() => api.avancarSituacao(c.codigo, c.etapa === "gestao" ? c.operacao : c.assinatura))}>
              {c.operacao === "Pendente" ? "Iniciar operação" : "Concluir operação"}
            </Botao>
          )}
        </div>
      );
  }
}

const TOM_CLAUSULA: Record<Clausula["estado"], TomStatus> = { Pendente: "pendente", Aprovada: "aprovada", Rejeitada: "rejeitada", Alterada: "andamento" };
const BTN = "cursor-pointer rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[12px] leading-[17px] font-semibold text-nv-btn-ink hover:bg-nv-step-off";

function CartaoClausula({ x, revisavel, executar, codigo, podeContinuar }: { x: Clausula; revisavel: boolean; executar: (f: () => Promise<ContratoT>) => Promise<unknown>; codigo: string; podeContinuar: () => Promise<boolean> }) {
  const [modo, setModo] = useState<"ver" | "alterar" | "rejeitar">("ver");
  const [texto, setTexto] = useState(x.texto);
  const [motivo, setMotivo] = useState("");
  const fechar = () => setModo("ver");
  const abrirAlterar = () => {
    setTexto(x.texto);
    setModo("alterar");
  };
  const textoInvalido = texto.trim().length === 0 || texto.trim() === x.texto || texto.length > 2000;
  const campo = "w-full rounded-[7px] border border-nv-btn-line bg-white px-2 py-[6px] text-[12px] leading-[17px] text-nv-ink";
  return (
    <div className="flex shrink-0 flex-col items-start gap-[3px] rounded-[7px] border border-nv-line bg-white px-[10px] py-[7px]">
      <div className="flex w-full items-center gap-2">
        <p className="flex-1 text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-primary">CLÁUSULA {x.numero}</p>
        <Status tom={TOM_CLAUSULA[x.estado]}>{x.estado}</Status>
      </div>
      <p className="text-[12px] leading-[17px] font-semibold text-nv-ink">{x.titulo}</p>
      {modo === "alterar" ? (
        <>
          <label className="sr-only" htmlFor={`texto-${x.numero}`}>Texto da cláusula {x.numero}</label>
          <textarea id={`texto-${x.numero}`} className={`${campo} min-h-[72px]`} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <div className="mt-[5px] flex gap-2">
            <Botao
              desabilitado={textoInvalido}
              onClick={() => {
                void executar(() => api.alterarClausula(codigo, x.numero, texto.trim()));
                fechar();
              }}
            >
              Salvar alteração
            </Botao>
            <button type="button" className={BTN} onClick={fechar}>Cancelar</button>
          </div>
        </>
      ) : (
        <p className="text-[11px] leading-4 text-nv-muted">{x.texto}</p>
      )}
      {x.estado === "Rejeitada" && x.motivo && <p className="text-[11px] leading-4 text-nv-rej-fg">Motivo da rejeição: {x.motivo}</p>}
      {x.estado === "Alterada" && x.textoOriginal && (
        <p className="text-[10px] leading-[14px] text-nv-muted">
          Texto original: <span className="line-through">{x.textoOriginal}</span>
        </p>
      )}
      {modo === "rejeitar" && (
        <>
          <label className="sr-only" htmlFor={`motivo-${x.numero}`}>Motivo da rejeição (opcional)</label>
          <input id={`motivo-${x.numero}`} className={campo} maxLength={500} placeholder="Motivo da rejeição (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <div className="mt-[5px] flex gap-2">
            <Botao
              onClick={() => {
                void executar(() => api.rejeitarClausula(codigo, x.numero, motivo.trim() || undefined));
                fechar();
              }}
            >
              Confirmar rejeição
            </Botao>
            <button type="button" className={BTN} onClick={fechar}>Cancelar</button>
          </div>
        </>
      )}
      {revisavel && modo === "ver" && x.estado !== "Aprovada" && (
        <div className="mt-[5px] flex flex-wrap gap-2">
          <button type="button" className={BTN} onClick={() => void podeContinuar().then((ok) => ok && executar(() => api.aprovarClausula(codigo, x.numero)))}>Manter cláusula</button>
          <button type="button" className={BTN} onClick={abrirAlterar}>Alterar</button>
          {x.estado !== "Rejeitada" && (
            <button
              type="button"
              className={BTN}
              onClick={() => {
                setMotivo("");
                setModo("rejeitar");
              }}
            >
              Rejeitar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Contrato() {
  const { codigo } = useParams();
  const { contrato: c, erro, executar, ocupado } = useContrato(codigo);
  if (!c) return <Carregando erro={erro} />;

  const emContexto = c.etapa === "contexto" && c.elaboracao !== "Arquivada";
  const aprovadas = c.clausulas.filter((x) => x.estado === "Aprovada").length;
  const podeAprovar = c.etapa === "revisao" && c.elaboracao !== "Arquivada";
  const aposRevisao = (c.etapa === "formalizacao" || c.etapa === "gestao") && c.elaboracao === "Aprovada internamente";
  const versao = c.etapa === "contexto" ? "Minuta V1 · rascunho" : "Minuta V1";

  return (
    <PaginaEstacao>
      <TituloElaboracao trilha={`ELABORAÇÃO  /  ${c.codigo}`} titulo={c.titulo} status={<ChipElaboracao c={c} />} />
      {erro && (
        <p role="alert" className="shrink-0 rounded-md bg-nv-pend-bg px-3 py-2 text-[12px] leading-[17px] text-nv-pend-fg">
          {erro}
        </p>
      )}
      <Estacao>
        <PainelConversa
          placeholder={emContexto ? "Escreva uma instrução para o assistente…" : "A conversa fica registrada; novas mensagens só na etapa Contexto e minuta."}
          desabilitado={!emContexto}
          onEnviar={(t, a) => executar(() => api.enviarMensagem(c.codigo, t, a))}
        >
          <div className="flex flex-col gap-[11px] px-[18px] py-[14px]">
            {c.mensagens.length === 0 && <p className="text-center text-[12px] leading-[17px] text-nv-muted">Sem mensagens registradas neste contrato.</p>}
            {c.mensagens.map((m, i) => (
              <div key={i} className={`flex w-full ${m.papel === "usuario" ? "justify-end" : ""}`}>
                <div className={`flex w-[500px] max-w-full flex-col gap-[5px] rounded-lg px-3 py-[9px] ${m.papel === "usuario" ? "bg-nv-msg-user" : "bg-nv-msg-ai"}`}>
                  <div className="flex items-center gap-[6px] whitespace-nowrap">
                    <span className={`text-[11px] leading-4 font-semibold ${m.papel === "usuario" ? "text-nv-ink" : "text-nv-primary"}`}>{m.autor}</span>
                    <span className="text-[10px] leading-[14px] font-medium text-nv-muted">{m.hora}</span>
                  </div>
                  {m.papel === "usuario" ? <p className="text-[12px] leading-[17px] whitespace-pre-line text-nv-ink">{m.texto}</p> : <TextoMensagem texto={m.texto} />}
                  {m.anexo && (
                    <span className="w-fit rounded-[7px] border border-nv-btn-line bg-white px-[9px] py-[7px] text-[11px] leading-[15px] font-medium text-nv-btn-ink">
                      {m.anexo.arquivo} <span className="text-[10px] text-nv-attach">{m.anexo.tamanho}</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </PainelConversa>
        <PainelDocumento
          subtitulo="Minuta de trabalho"
          etiqueta={versao}
          rodape={
            <>
              <div className="h-px shrink-0 bg-nv-line" />
              <div className="flex shrink-0 flex-col gap-[6px] bg-white px-[14px] py-[10px]">
                <fieldset disabled={ocupado} className="contents">
                  <Acoes c={c} executar={executar} />
                </fieldset>
              </div>
            </>
          }
        >
          <p className="shrink-0 text-[10px] leading-[14px] font-bold tracking-[1.3px] whitespace-pre text-nv-primary">{`${c.codigo}  /  MINUTA V1`}</p>
          <p className="shrink-0 text-[18px] leading-[26px] font-semibold text-nv-ink">{c.titulo}</p>
          <p className="shrink-0 text-[11px] leading-4 text-nv-muted">
            {c.empresa} · {c.responsavel}
          </p>
          <Situacao c={c} compacta={aposRevisao} />
          {aposRevisao && <PreviaContrato codigo={c.codigo} />}
          {!aposRevisao && c.clausulas.length > 0 && (
            <>
              <div className="flex shrink-0 items-center gap-[6px]">
                <p className="flex-1 text-[10px] leading-[14px] font-bold tracking-[1.3px] text-nv-muted">REVISÃO DE CLÁUSULAS</p>
                <p className="text-[11px] leading-4 font-semibold text-nv-primary">
                  {aprovadas} de {c.clausulas.length} aprovadas
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {c.clausulas.map((x) => (
                  <div key={x.numero} className={`h-1 flex-1 rounded-sm ${x.estado === "Aprovada" ? "bg-nv-primary" : "bg-nv-line"}`} />
                ))}
              </div>
            </>
          )}
          {!aposRevisao && c.clausulas.map((x) => (
            <CartaoClausula key={`${c.codigo}-${x.numero}-${x.estado}-${x.texto}`} x={x} revisavel={podeAprovar} executar={executar} codigo={c.codigo} podeContinuar={() => confirmarADefinir(c)} />
          ))}
        </PainelDocumento>
      </Estacao>
    </PaginaEstacao>
  );
}
