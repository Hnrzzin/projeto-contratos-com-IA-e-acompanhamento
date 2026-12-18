// IA SIMULADA (sem modelo real, sem rede): recebe uma mensagem pronta e devolve os dados estruturados do contrato.
// Serve para ver o fluxo completo (mensagem -> dados -> PDF) antes de existir a IA de verdade (T-002/D-30).
// Só dados fictícios. Quando a IA real chegar, ela substitui apenas esta função.
import type { DadosContrato } from "./modelo-contrato.js";

const NOVALE = { razaoSocial: "NOVALE (dados da contratada a preencher)", representante: "" };

const n = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function achar(m: string, rotulos: string[]): string | undefined {
  for (const r of rotulos) {
    const re = new RegExp(`${r}\\s*[:=]\\s*([^\\n;,]+)`, "i");
    const x = m.match(re);
    if (x) return x[1]!.trim();
  }
  return undefined;
}

const MODULOS_INTERMEDIARIOS = [
  ["Fundação", "Infraestrutura, ambientes, modelo de dados, cadastro e autenticação de usuários."],
  ["Operação", "Fluxos principais da plataforma, regras de negócio e validações."],
  ["Campanhas e regras", "Motor de campanhas e de pontuação, formulários configuráveis e catálogo."],
  ["Carteira e resgates", "Carteira, extrato, expiração, resgates e seus status."],
  ["Relatórios e painéis", "Rankings, relatórios gerenciais, painéis e trilha de auditoria."],
] as const;
const ULTIMO_MODULO = ["Homologação e produção", "Testes integrados, testes de carga, homologação assistida e entrada em produção."] as const;
const PADRAO_QTD = 4;

const CLAUSULAS_BASE = [
  ["Objeto e escopo", ["Constitui objeto deste Contrato o fornecimento, pela CONTRATADA à CONTRATANTE, da solução descrita no Anexo I.", "O escopo funcional é o definido no documento de escopo acordado entre as partes, que é a referência principal.", "Alterações de escopo dependem de acordo escrito entre os responsáveis das partes e podem revisar prazo e valor."]],
  ["Prazo, entregas e aceite", ["As entregas seguem o cronograma do Anexo II.", "A CONTRATANTE valida cada entrega no prazo indicado no Anexo II; o silêncio no prazo equivale ao aceite.", "Atrasos causados pela CONTRATANTE suspendem as datas subsequentes por período equivalente."]],
  ["Preço e forma de pagamento", ["O preço e o calendário de pagamento são os do Anexo II.", "A nota fiscal é emitida com antecedência mínima de 7 dias em relação à data de pagamento.", "Atraso no pagamento sujeita a CONTRATANTE a multa e juros previstos em lei."]],
  ["Obrigações das partes", ["A CONTRATADA executa o objeto com diligência e informa riscos e atrasos de que tiver conhecimento.", "A CONTRATANTE fornece informações, acessos e validações no prazo e designa um responsável."]],
  ["Confidencialidade e proteção de dados", ["As partes mantêm sigilo sobre as informações trocadas e cumprem a legislação de proteção de dados pessoais."]],
  ["Vigência, rescisão e foro", ["O contrato vigora até a conclusão das entregas e dos pagamentos; qualquer parte pode rescindi-lo por descumprimento não sanado em 15 dias.", "Fica eleito o foro da comarca da sede da CONTRATADA."]],
] as const;

export function simularIA(mensagem: string): DadosContrato {
  const t = n(mensagem);
  const contratante = achar(mensagem, ["contratante", "cliente", "empresa"]) ?? "Cliente Exemplo Ltda.";
  const representante = (achar(mensagem, ["representante", "responsavel", "responsável"]) ?? "").split(/\.\s/)[0]!.trim();
  const cnpj = achar(mensagem, ["cnpj"]);
  const nMod = Math.min(8, Math.max(1, Number(mensagem.match(/(\d+)\s*m[oó]dulos?/i)?.[1] ?? PADRAO_QTD)));
  const valorTexto = mensagem.match(/R\$\s*([\d.]+(?:,\d{2})?)/i)?.[1];
  const valor = valorTexto ? Number(valorTexto.replace(/\./g, "").replace(",", ".")) : 100000;
  const programa = achar(mensagem, ["programa", "projeto"]) ?? (t.includes("manuten") ? "Manutenção e suporte" : "Plataforma digital");

  const modulos = Array.from({ length: nMod }, (_, i) => {
    const m = i === nMod - 1 && nMod > 1 ? ULTIMO_MODULO : MODULOS_INTERMEDIARIOS[Math.min(i, MODULOS_INTERMEDIARIOS.length - 1)]!;
    return { n: i + 1, frente: m[0], abrangencia: m[1] };
  });
  const hoje = new Date();
  const dia = (k: number) => new Date(hoje.getTime() + k * 14 * 86400000).toLocaleDateString("pt-BR");
  const cronograma = modulos.map((m, i) => ({ n: m.n, entrega: m.frente, data: dia(i + 1), validacao: "5 dias úteis" }));
  const parcelas = Math.min(nMod, 4);
  const pagamentos = Array.from({ length: parcelas }, (_, i) => ({ descricao: `Parcela ${i + 1} de ${parcelas}`, data: dia(i + 2), valor: moeda(valor / parcelas) }));

  return {
    titulo: t.includes("licenc") ? "Contrato de desenvolvimento e licenciamento de plataforma digital" : "Contrato de prestação de serviços",
    programa,
    contratada: NOVALE,
    contratante: { razaoSocial: contratante, cnpj, representante },
    clausulas: CLAUSULAS_BASE.map(([titulo, itens]) => ({ titulo, itens: [...itens] })),
    modulos,
    cronograma,
    pagamentos,
    concorrentes: [],
    valorTotal: moeda(valor),
    local: "São José dos Campos/SP",
  };
}

/**
 * O que o modo simulado pode afirmar sobre um contrato real do sistema: só o que foi escrito no pedido.
 * Sem valor padrão, datas, parcelas, módulos ou cláusulas de modelo (FUN-01).
 */
export function lerDoPedido(titulo: string, empresa: string, pedido: string): DadosContrato {
  const valorTexto = pedido.match(/R\$\s*([\d.]+(?:,\d{2})?)/i)?.[1];
  const representante = (achar(pedido, ["representante", "responsavel", "responsável"]) ?? "").split(/\.\s/)[0]!.trim();
  const cnpj = achar(pedido, ["cnpj"]);
  return {
    titulo,
    programa: "",
    contratada: NOVALE,
    contratante: { razaoSocial: empresa, ...(cnpj ? { cnpj } : {}), ...(representante ? { representante } : {}) },
    clausulas: [],
    modulos: [],
    cronograma: [],
    pagamentos: [],
    concorrentes: [],
    ...(valorTexto ? { valorTotal: moeda(Number(valorTexto.replace(/\./g, "").replace(",", "."))) } : {}),
    local: "",
  };
}

/** Texto que a IA simulada "lê" do contrato: o pedido feito na conversa (módulos, valor, representante) mais título e empresa. */
export function textoDoContrato(c: { titulo: string; empresa: string; mensagens: { papel: string; texto: string }[] }): string {
  const pedido = c.mensagens.filter((m) => m.papel === "usuario").map((m) => m.texto).join("\n");
  return `${pedido}\n${c.titulo}. Contratante: ${c.empresa}`;
}
