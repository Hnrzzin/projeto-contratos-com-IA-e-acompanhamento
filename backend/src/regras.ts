import { ETAPAS, ErroDominio, type Contrato, type EstadoAssinatura } from "./tipos.js";

const SEQ_ASSINATURA: EstadoAssinatura[] = ["Aguardando envio", "Enviada", "Parcialmente assinada", "Assinada"];

function exigirAtivo(c: Contrato) {
  if (c.elaboracao === "Arquivada") throw new ErroDominio("Contrato arquivado não avança.", 409);
}

/** Avança o contrato para a próxima etapa, se as condições da etapa atual forem cumpridas. Muta o objeto recebido. */
export function avancarEtapaRegra(c: Contrato): void {
  exigirAtivo(c);
  switch (c.etapa) {
    case "contexto":
      if (c.clausulas.length === 0) throw new ErroDominio("Ainda não há minuta para revisar.", 409);
      c.etapa = "revisao";
      c.elaboracao = "Em revisão";
      return;
    case "revisao":
      if (c.clausulas.some((x) => x.estado !== "Aprovada")) throw new ErroDominio("Aprove todas as cláusulas antes de avançar.", 409);
      c.etapa = "formalizacao";
      c.elaboracao = "Aprovada internamente";
      c.assinatura = "Aguardando envio";
      return;
    case "formalizacao":
      if (c.assinatura !== "Assinada" && c.assinatura !== "Formalizada") throw new ErroDominio("O documento ainda não foi assinado.", 409);
      c.etapa = "gestao";
      c.vigencia = "Vigente internamente";
      c.operacao = "Pendente";
      return;
    case "gestao":
      throw new ErroDominio("O contrato já está na última etapa.", 409);
  }
}

/** Avança a situação dentro da etapa (assinatura na formalização; operação na gestão). */
export function avancarSituacaoRegra(c: Contrato): void {
  exigirAtivo(c);
  if (c.etapa === "formalizacao") {
    const i = SEQ_ASSINATURA.indexOf(c.assinatura ?? "Aguardando envio");
    if (i < 0 || i >= SEQ_ASSINATURA.length - 1) throw new ErroDominio("A assinatura já está concluída.", 409);
    c.assinatura = SEQ_ASSINATURA[i + 1];
    return;
  }
  if (c.etapa === "gestao") {
    if (c.operacao === "Pendente") c.operacao = "Em andamento";
    else if (c.operacao === "Em andamento") c.operacao = "Concluída";
    else throw new ErroDominio("A operação já está concluída.", 409);
    return;
  }
  throw new ErroDominio("Esta etapa não tem situação a avançar.", 409);
}

export function aprovarClausulaRegra(c: Contrato, numero: string): void {
  exigirAtivo(c);
  if (c.etapa !== "revisao") throw new ErroDominio("Cláusulas só são aprovadas na etapa de revisão.", 409);
  const cl = c.clausulas.find((x) => x.numero === numero);
  if (!cl) throw new ErroDominio("Cláusula não encontrada.", 404);
  cl.estado = "Aprovada";
  delete cl.motivo;
}

function clausulaEditavel(c: Contrato, numero: string) {
  exigirAtivo(c);
  if (c.etapa !== "revisao") throw new ErroDominio("Cláusulas só são revisadas na etapa de revisão.", 409);
  const cl = c.clausulas.find((x) => x.numero === numero);
  if (!cl) throw new ErroDominio("Cláusula não encontrada.", 404);
  if (cl.estado === "Aprovada") throw new ErroDominio("Cláusula aprovada não pode ser rejeitada ou alterada.", 409);
  return cl;
}

export function rejeitarClausulaRegra(c: Contrato, numero: string, motivo?: string): void {
  const cl = clausulaEditavel(c, numero);
  cl.estado = "Rejeitada";
  cl.motivo = motivo;
}

export function alterarClausulaRegra(c: Contrato, numero: string, texto: string): void {
  const cl = clausulaEditavel(c, numero);
  if (texto === cl.texto) throw new ErroDominio("O novo texto é igual ao atual.", 422);
  cl.textoOriginal ??= cl.texto;
  cl.texto = texto;
  cl.estado = "Alterada";
  delete cl.motivo;
}

/** Na etapa Contexto e minuta a minuta ainda é rascunho: a IA pode reescrever o texto de cláusula Pendente (continua Pendente, sem histórico de alteração). */
export function reescreverRascunhoRegra(c: Contrato, numero: string, texto: string): void {
  exigirAtivo(c);
  if (c.etapa !== "contexto") throw new ErroDominio("O rascunho só pode ser reescrito na etapa Contexto e minuta.", 409);
  const cl = c.clausulas.find((x) => x.numero === numero);
  if (!cl) throw new ErroDominio("Cláusula não encontrada.", 404);
  if (cl.estado !== "Pendente") throw new ErroDominio("Só cláusula pendente pode ser reescrita.", 409);
  if (texto === cl.texto) throw new ErroDominio("O novo texto é igual ao atual.", 422);
  cl.texto = texto;
}

/** Arquivar tira o contrato do andamento sem apagar nada (o registro e o histórico ficam). Vale em qualquer etapa; arquivar duas vezes é recusado. */
export function arquivarRegra(c: Contrato): void {
  if (c.elaboracao === "Arquivada") throw new ErroDominio("Este contrato já está arquivado.", 409);
  c.elaboracao = "Arquivada";
}

export function registrarAssinaturasRegra(c: Contrato): void {
  exigirAtivo(c);
  if (c.assinatura !== "Formalizada") c.assinatura = "Assinada";
}

export function indiceEtapa(c: Contrato): number {
  return ETAPAS.indexOf(c.etapa);
}
