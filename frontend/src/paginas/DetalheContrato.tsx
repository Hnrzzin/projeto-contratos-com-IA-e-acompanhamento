import { ArrowLeft, BarChart3, FileText, PenLine, Send, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useContrato } from "../api/contratos";
import { Carregando, ChipAssinatura, ChipElaboracao, signatarios } from "../componentes/estados";
import { Botao, Etiqueta, NotaContexto, Pagina, Status } from "../componentes/ui";
import { Delegacao } from "./Delegacao";
import { EnvioAssinatura } from "./EnvioAssinatura";
import { ASSINADOS, EM_ASSINATURA, GERADOS, GESTAO } from "../fixtures/visao";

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

/** Tudo de um contrato em um lugar: elaboração, formalização e gestão operacional (pedido do usuário, 16/12/2026). */
export function DetalheContrato() {
  const { codigo } = useParams();
  const { contrato: c, erro } = useContrato(codigo);
  if (!c) return <Carregando erro={erro} />;

  const emAssinatura = EM_ASSINATURA.find((d) => d.codigo === c.codigo);
  const assinado = ASSINADOS.find((d) => d.codigo === c.codigo);
  const gerado = GERADOS.find((d) => d.codigo === c.codigo);
  const gestao = GESTAO.find((g) => g.codigo === c.codigo);
  const aprovadas = c.clausulas.filter((x) => x.estado === "Aprovada").length;
  const modulosAceitos = gestao?.modulos.filter((m) => m.aceito).length ?? 0;

  return (
    <Pagina>
      <Link to="/elaboracao/historico" className="inline-flex w-fit items-center gap-2 text-[12px] font-semibold text-nv-primary">
        <ArrowLeft size={14} /> Voltar ao histórico
      </Link>
      <div className="flex w-full items-center gap-5">
        <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
          <p className="text-[10px] leading-[14px] font-bold tracking-[1.45px] text-nv-primary">{c.codigo}</p>
          <h1 className="text-[30px] leading-[42px] font-semibold text-nv-ink">{c.titulo}</h1>
          <p className="text-[14px] leading-5 text-nv-muted">
            {c.empresa} · Responsável: {c.responsavel}
          </p>
        </div>
        <ChipElaboracao c={c} />
      </div>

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

      <Bloco icone={Send} titulo="Envio e assinatura">
        <EnvioAssinatura codigo={c.codigo} />

      <Bloco icone={Users} titulo="Acompanhamento e delegação">
        <Delegacao codigo={c.codigo} />
      </Bloco>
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
