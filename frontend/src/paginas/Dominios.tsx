import { BarChart3, Check, PenLine, ShieldCheck } from "lucide-react";
import { Botao, CabecalhoPagina, CelulaPrincipal, Destaque, Etiqueta, LinkAcao, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";
import { ASSINATURAS, CARTEIRA } from "../fixtures/dados";

function Aviso({ children }: { children: string }) {
  return <p className="text-[11px] leading-4 text-nv-muted">{children}</p>;
}

export function Formalizacao() {
  return (
    <Pagina>
      <CabecalhoPagina
        trilha="02  /  FORMALIZAÇÃO E ASSINATURAS"
        titulo="Fila de assinaturas"
        subtitulo="Acompanhe o envio, o retorno dos signatários e o registro do documento assinado."
      />
      <Destaque
        icone={PenLine}
        sobretitulo="FLUXO DE ASSINATURAS"
        titulo="Do PDF definitivo ao documento assinado"
        texto="Separe o que ainda precisa ser enviado do que já voltou com assinatura."
        indicadores={[
          { valor: "01", rotulo: "A enviar" },
          { valor: "01", rotulo: "Assinado" },
        ]}
      />
      <Tabela
        titulo="Documentos em formalização"
        contagem={`${ASSINATURAS.length} registros`}
        linhas={ASSINATURAS}
        colunas={[
          { rotulo: "DOCUMENTO", celula: (a) => <CelulaPrincipal titulo={a.titulo} codigo={a.codigo} /> },
          { rotulo: "EMPRESA", largura: 210, celula: (a) => <Texto>{a.empresa}</Texto> },
          { rotulo: "SIGNATÁRIOS", largura: 126, celula: (a) => <Texto>{a.signatarios}</Texto> },
          {
            rotulo: "SITUAÇÃO",
            largura: 145,
            celula: (a) => (a.situacao === "envio" ? <Etiqueta cor="envio">A enviar</Etiqueta> : <Etiqueta cor="assinado">Assinado</Etiqueta>),
          },
          {
            rotulo: "PRÓXIMA ETAPA",
            largura: 163,
            celula: (a) => (a.situacao === "assinado" ? <LinkAcao para="/operacao">{a.proxima}</LinkAcao> : <Texto>{a.proxima}</Texto>),
          },
        ]}
      />
      <NotaContexto
        icone={Check}
        titulo="A gestão começa com o documento assinado"
        texto="Depois da assinatura, acompanhe vigência, responsáveis e próximos marcos na carteira."
        acao={<Botao variante="secundario" para="/operacao">Ir à gestão operacional</Botao>}
      />
      <Aviso>Proposta conceitual · Os estados de assinatura são ilustrativos.</Aviso>
    </Pagina>
  );
}

export function Operacao() {
  return (
    <Pagina>
      <CabecalhoPagina trilha="03  /  GESTÃO OPERACIONAL" titulo="Carteira de contratos" subtitulo="Acompanhe a vigência e os próximos marcos dos contratos já assinados." />
      <Destaque
        icone={BarChart3}
        sobretitulo="CARTEIRA ATIVA"
        titulo="O contrato depois da assinatura"
        texto="Acompanhe as datas contratuais e quem responde pelo próximo marco."
        indicadores={[
          { valor: "01", rotulo: "Contrato vigente" },
          { valor: "01", rotulo: "Marco próximo" },
        ]}
      />
      <Tabela
        titulo="Contratos assinados"
        contagem={`${CARTEIRA.length} registro`}
        linhas={CARTEIRA}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "RESPONSÁVEL", largura: 133, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "SITUAÇÃO", largura: 105, celula: (c) => <Etiqueta cor="assinado">{c.situacao}</Etiqueta> },
          { rotulo: "VIGÊNCIA ATÉ", largura: 121, celula: (c) => <Texto>{c.vigencia}</Texto> },
          { rotulo: "PRÓXIMO MARCO", largura: 236, celula: (c) => <CelulaPrincipal titulo={c.marco} codigo={c.marcoDetalhe} /> },
        ]}
      />
      <NotaContexto
        icone={ShieldCheck}
        titulo="O documento assinado permanece na formalização"
        texto="Volte à fila de assinaturas para consultar a situação do documento e sua origem."
        acao={<Botao variante="secundario" para="/formalizacao">Voltar à formalização</Botao>}
      />
      <Aviso>Proposta conceitual · O contrato e as datas da carteira são ilustrativos.</Aviso>
    </Pagina>
  );
}
