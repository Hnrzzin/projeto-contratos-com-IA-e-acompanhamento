import { ArrowLeft, BarChart3, CalendarClock, CheckCircle2, FileText, PenLine, Send, TriangleAlert, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useDados } from "../api/backend";
import { useContrato } from "../api/contratos";
import { Carregando, ChipAssinatura, ChipElaboracao, signatarios } from "../componentes/estados";
import { Botao, Etiqueta, NotaContexto, Pagina, Status } from "../componentes/ui";
import { Delegacao } from "./Delegacao";
import { EnvioAssinatura } from "./EnvioAssinatura";
import { ASSINADOS, EM_ASSINATURA, GERADOS, GESTAO } from "../fixtures/visao";
import { atrasada, formatarData } from "../fixtures/perfis";
import { estadoGeral } from "./Contratos";

function Bloco({ icone: Icone, titulo, acao, children }: { icone: typeof FileText; titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex w-full flex-col overflow-hidden rounded-[10px] border border-nv-line bg-white">
      <div className="flex items-center gap-[10px] px-[18px] py-[14px]">
        <div className="rounded-[7px] bg-nv-tint p-2 text-nv-primary">
          <Icone size={16} />
        </div>
        <h2 className="flex-1 text-[16px] leading-[23px] font-semibold text-nv-ink">{titulo}</h2>
        {acao}
      </div>
      <div className="flex flex-col border-t border-nv-line">{children}</div>
    </section>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-nv-line px-[18px] py-[11px] first:border-t-0">
      <span className="w-[170px] shrink-0 text-[12px] font-medium text-nv-muted">{rotulo}</span>
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-nv-ink">{children}</span>
    </div>
  );
}


type EtapaAdm = { id: string; contrato: string; modulo: string; etapa: string; prazo: string | null; concluida: boolean; funcionario: string };

function Cartao({ icone: Icone, rotulo, valor, detalhe, classe = "bg-nv-tint text-nv-primary" }: { icone: typeof FileText; rotulo: string; valor: ReactNode; detalhe?: string; classe?: string }) {
  return (
    <div className="flex min-w-[200px] flex-1 items-start gap-3 rounded-[10px] border border-nv-line bg-white px-4 py-3">
      <span className={`rounded-lg p-2 ${classe}`}>
        <Icone size={17} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col gap-[2px]">
        <span className="text-[11px] font-semibold tracking-[0.6px] text-nv-muted">{rotulo}</span>
        <span className="text-[14px] leading-5 font-semibold text-nv-ink">{valor}</span>
        {detalhe && <span className="text-[12px] text-nv-muted">{detalhe}</span>}
      </div>
    </div>
  );
}

/** Etapas deste contrato por responsável (só leitura; a troca de responsável continua em "Acompanhamento e delegação"). */
function Cronograma({ etapas }: { etapas: EtapaAdm[] }) {
  const abertas = etapas.filter((e) => !e.concluida).sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
  const feitas = etapas.filter((e) => e.concluida).sort((a, b) => (b.prazo ?? "").localeCompare(a.prazo ?? ""));
  const nomes = [...new Set(abertas.map((e) => e.funcionario))];
  if (etapas.length === 0) return <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">Ainda não há etapas para este contrato. Elas aparecem depois de montar o acompanhamento.</p>;
  return (
    <>
      <div className="grid gap-3 px-[18px] py-[14px] md:grid-cols-2">
        {nomes.length === 0 && <p className="text-[13px] text-nv-muted">Nenhuma etapa em aberto.</p>}
        {nomes.map((n) => {
          const dele = abertas.filter((e) => e.funcionario === n);
          return (
            <section key={n} aria-label={`Etapas de ${n}`} className="flex flex-col gap-2 rounded-[8px] border border-nv-line bg-nv-panel p-3">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-nv-ink">
                <User size={14} aria-hidden="true" />
                {n}
                <span className="ml-auto text-[11px] font-medium text-nv-muted">{`${dele.length} em aberto${dele.some((e) => atrasada(e.prazo, e.concluida)) ? " · com atraso" : ""}`}</span>
              </h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {dele.slice(0, 3).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-2 text-[12px] text-nv-ink">
                    <span className="font-medium">{e.etapa}</span>
                    <span className="text-nv-muted">{formatarData(e.prazo)}</span>
                    {atrasada(e.prazo, e.concluida) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-nv-rej-bg px-2 py-[1px] text-[11px] font-semibold text-nv-rej-fg">
                        <TriangleAlert size={11} aria-hidden="true" />
                        Atrasada
                      </span>
                    )}
                  </li>
                ))}
                {dele.length > 3 && <li className="text-[11px] text-nv-muted">{`e mais ${dele.length - 3}`}</li>}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="border-t border-nv-line px-[18px] py-[12px]">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-nv-ink">
          <CheckCircle2 size={14} className="text-nv-ok-fg" aria-hidden="true" />
          {`Já concluídas · ${feitas.length}`}
        </h3>
        {feitas.length === 0 ? (
          <p className="pt-1 text-[12px] text-nv-muted">Nenhuma etapa concluída ainda.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-2">
            {feitas.slice(0, 5).map((e) => (
              <li key={e.id} className="text-[12px] text-nv-ink">{`${e.etapa} · prazo ${formatarData(e.prazo)} · ${e.funcionario}`}</li>
            ))}
          </ul>
        )}
        <p className="pt-2 text-[11px] text-nv-muted">O sistema ainda não guarda quem concluiu e quando; só mostra que a etapa foi concluída.</p>
      </div>
    </>
  );
}

/** Tudo de um contrato em um lugar: elaboração, formalização e gestão operacional (pedido do usuário, 16/12/2026). */
export function DetalheContrato() {
  const { codigo } = useParams();
  const { contrato: c, erro } = useContrato(codigo);
  const { dados: acomp } = useDados<{ etapas: EtapaAdm[] }>("/adm/acompanhamento");
  if (!c) return <Carregando erro={erro} />;
  const etapas = (acomp?.etapas ?? []).filter((e) => e.contrato === c.codigo);
  const emAberto = etapas.filter((e) => !e.concluida);
  const atrasadas = emAberto.filter((e) => atrasada(e.prazo, e.concluida));
  const proxima = [...emAberto].sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"))[0];
  const estado = estadoGeral(c);

  const emAssinatura = EM_ASSINATURA.find((d) => d.codigo === c.codigo);
  const assinado = ASSINADOS.find((d) => d.codigo === c.codigo);
  const gerado = GERADOS.find((d) => d.codigo === c.codigo);
  const gestao = GESTAO.find((g) => g.codigo === c.codigo);
  const aprovadas = c.clausulas.filter((x) => x.estado === "Aprovada").length;
  const modulosAceitos = gestao?.modulos.filter((m) => m.aceito).length ?? 0;

  return (
    <Pagina>
      <Link to="/contratos" className="inline-flex w-fit items-center gap-2 text-[12px] font-semibold text-nv-link">
        <ArrowLeft size={14} aria-hidden="true" /> Voltar para contratos
      </Link>
      <div className="flex w-full items-center gap-5">
        <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
          <p className="text-[10px] leading-[14px] font-bold tracking-[1.45px] text-nv-primary">{c.codigo}</p>
          <h1 className="text-[30px] leading-[42px] font-semibold text-nv-ink">{c.titulo}</h1>
          <p className="text-[14px] leading-5 text-nv-muted">
            {c.empresa} · Responsável: {c.responsavel}
          </p>
        </div>
        <Status tom={estado.tom}>{estado.rotulo}</Status>
      </div>

      <div className="flex flex-wrap gap-3">
        <Cartao icone={FileText} rotulo="SITUAÇÃO" valor={estado.rotulo} detalhe={c.assinatura ? `Assinaturas: ${signatarios(c)}` : undefined} />
        <Cartao
          icone={CalendarClock}
          rotulo="PRÓXIMA ETAPA"
          valor={proxima ? proxima.etapa : "Sem etapa em aberto"}
          detalhe={proxima ? `${formatarData(proxima.prazo)} · ${proxima.funcionario}` : undefined}
        />
        <Cartao
          icone={atrasadas.length > 0 ? TriangleAlert : CheckCircle2}
          classe={atrasadas.length > 0 ? "bg-nv-rej-bg text-nv-rej-fg" : "bg-nv-ok-bg text-nv-ok-fg"}
          rotulo="ETAPAS EM ABERTO"
          valor={`${emAberto.length}`}
          detalhe={atrasadas.length > 0 ? `${atrasadas.length} atrasada${atrasadas.length === 1 ? "" : "s"}` : "Nenhuma atrasada"}
        />
      </div>

      <Bloco icone={CalendarClock} titulo="Cronograma por responsável">
        <Cronograma etapas={etapas} />
      </Bloco>

      <Bloco icone={Users} titulo="Acompanhamento e delegação">
        <Delegacao codigo={c.codigo} />
      </Bloco>

      <Bloco icone={Send} titulo="Envio e assinatura">
        <EnvioAssinatura codigo={c.codigo} />
      </Bloco>

      <Bloco
        icone={FileText}
        titulo="Elaboração"
        acao={<Botao variante="secundario" para={`/elaboracao/contrato/${c.codigo}`}>{c.elaboracao === "Aprovada internamente" ? "Ver elaboração" : "Retomar elaboração"}</Botao>}
      >
        <Linha rotulo="Situação"><ChipElaboracao c={c} /></Linha>
        <Linha rotulo="Cláusulas aprovadas">{c.clausulas.length === 0 ? "Nenhuma cláusula ainda" : `${aprovadas} de ${c.clausulas.length}`}</Linha>
        <Linha rotulo="Criado em">{c.criadoEm}</Linha>
        <Linha rotulo="Última atualização">{c.atualizadoEm}</Linha>
      </Bloco>

      <Bloco icone={PenLine} titulo="Formalização e assinaturas">
        <Linha rotulo="Situação">{c.assinatura ? <ChipAssinatura c={c} /> : <Etiqueta>Ainda não enviado</Etiqueta>}</Linha>
        {c.assinatura && <Linha rotulo="Assinaturas">{signatarios(c)}</Linha>}
        {gerado && <Linha rotulo="PDF gerado">{`${gerado.paginas} páginas · ${gerado.geradoEm}`}</Linha>}
        {emAssinatura && (
          <>
            <Linha rotulo="Enviado em">{emAssinatura.enviadoEm}</Linha>
            {emAssinatura.signatarios.map((s) => (
              <Linha key={s.nome} rotulo={s.papel}>
                {s.nome} · {s.assinouEm ? `assinou em ${s.assinouEm}` : "assinatura pendente"}
              </Linha>
            ))}
          </>
        )}
        {assinado && <Linha rotulo="Concluído em">{`${assinado.concluidoEm} · ${assinado.assinaturas} assinaturas`}</Linha>}
        {!c.assinatura && !gerado && !emAssinatura && !assinado && (
          <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">A formalização começa depois que o contrato for aprovado internamente.</p>
        )}
      </Bloco>

      <Bloco
        icone={BarChart3}
        titulo="Gestão operacional"
        acao={gestao ? <Botao para={`/operacao?contrato=${encodeURIComponent(c.codigo)}`}>Abrir na carteira de contratos</Botao> : undefined}
      >
        {gestao ? (
          <>
            <Linha rotulo="Vigência até">{gestao.vigenciaAte}</Linha>
            <Linha rotulo="Módulos">{gestao.modulos.length}</Linha>
            <Linha rotulo="Módulos aceitos">
              {modulosAceitos === gestao.modulos.length ? <Status tom="aprovada">{`${modulosAceitos} de ${gestao.modulos.length}`}</Status> : `${modulosAceitos} de ${gestao.modulos.length}`}
            </Linha>
          </>
        ) : (
          <p className="px-[18px] py-[13px] text-[12px] text-nv-muted">Este contrato ainda não está na carteira. A gestão operacional começa depois da assinatura.</p>
        )}
      </Bloco>

      <NotaContexto icone={FileText} titulo="Dados de demonstração" texto="A situação da formalização e a gestão operacional ainda usam dados fictícios. O envio e assinatura já usa o banco." />
    </Pagina>
  );
}
