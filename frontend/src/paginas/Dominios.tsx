import { BarChart3, Check, PenLine, ShieldCheck } from "lucide-react";
import { useContratos } from "../api/contratos";
import { Carregando, ChipAssinatura, signatarios } from "../componentes/estados";
import { Botao, CabecalhoPagina, CelulaPrincipal, Destaque, Etiqueta, LinkAcao, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";

function Aviso({ children }: { children: string }) {
  return <p className="text-[11px] leading-4 text-nv-muted">{children}</p>;
}

const rotulo = (n: number) => (n === 1 ? "1 registro" : `${n} registros`);
const dois = (n: number) => String(n).padStart(2, "0");

const PROXIMA: Record<string, string> = {
  "Aguardando envio": "Enviar aos signatários",
  Enviada: "Aguardar retorno",
  "Parcialmente assinada": "Aguardar demais assinaturas",
  Assinada: "Abrir contrato",
  Formalizada: "Abrir contrato",
};

export function Formalizacao() {
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  const lista = contratos.filter((c) => c.assinatura);
  const aEnviar = lista.filter((c) => c.assinatura === "Aguardando envio").length;
  const assinados = lista.filter((c) => c.assinatura === "Assinada" || c.assinatura === "Formalizada").length;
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
          { valor: dois(aEnviar), rotulo: "A enviar" },
          { valor: dois(assinados), rotulo: "Assinado" },
        ]}
      />
      <Tabela
        titulo="Documentos em formalização"
        vazio="Nenhum documento em formalização."
        contagem={rotulo(lista.length)}
        linhas={lista}
        colunas={[
          { rotulo: "DOCUMENTO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "EMPRESA", largura: 210, celula: (c) => <Texto>{c.empresa}</Texto> },
          { rotulo: "SIGNATÁRIOS", largura: 110, celula: (c) => <Texto>{signatarios(c)}</Texto> },
          { rotulo: "SITUAÇÃO", largura: 170, celula: (c) => <ChipAssinatura c={c} /> },
          {
            rotulo: "PRÓXIMA ETAPA",
            largura: 190,
            celula: (c) => <LinkAcao para={`/elaboracao/contrato/${c.codigo}`}>{PROXIMA[c.assinatura ?? ""] ?? "Abrir contrato"}</LinkAcao>,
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
  const { contratos, erro } = useContratos();
  if (!contratos) return <Carregando erro={erro} />;
  const lista = contratos.filter((c) => c.etapa === "gestao");
  const marcos = lista.filter((c) => c.proximoMarco).length;
  return (
    <Pagina>
      <CabecalhoPagina trilha="03  /  GESTÃO OPERACIONAL" titulo="Carteira de contratos" subtitulo="Acompanhe a vigência e os próximos marcos dos contratos já assinados." />
      <Destaque
        icone={BarChart3}
        sobretitulo="CARTEIRA ATIVA"
        titulo="O contrato depois da assinatura"
        texto="Acompanhe as datas contratuais e quem responde pelo próximo marco."
        indicadores={[
          { valor: dois(lista.length), rotulo: "Contrato vigente" },
          { valor: dois(marcos), rotulo: "Marco próximo" },
        ]}
      />
      <Tabela
        titulo="Contratos assinados"
        vazio="Nenhum contrato assinado ainda."
        contagem={rotulo(lista.length)}
        linhas={lista}
        colunas={[
          { rotulo: "CONTRATO", celula: (c) => <CelulaPrincipal titulo={c.titulo} codigo={c.codigo} /> },
          { rotulo: "RESPONSÁVEL", largura: 133, celula: (c) => <Texto>{c.responsavel}</Texto> },
          { rotulo: "SITUAÇÃO", largura: 150, celula: (c) => <Etiqueta cor="assinado">{c.vigencia ?? "—"}</Etiqueta> },
          { rotulo: "OPERAÇÃO", largura: 110, celula: (c) => <Texto>{c.operacao ?? "—"}</Texto> },
          { rotulo: "VIGÊNCIA ATÉ", largura: 110, celula: (c) => <Texto>{c.vigenciaAte ?? "—"}</Texto> },
          {
            rotulo: "PRÓXIMO MARCO",
            largura: 220,
            celula: (c) => (c.proximoMarco ? <CelulaPrincipal titulo={c.proximoMarco.titulo} codigo={c.proximoMarco.detalhe} /> : <Texto>—</Texto>),
          },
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
