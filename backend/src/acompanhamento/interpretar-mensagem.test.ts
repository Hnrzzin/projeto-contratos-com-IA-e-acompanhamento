import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretarMensagem } from "./interpretar-mensagem.js";

const MSG = `Segue um exemplo fictício de fluxo mensal, conforme cronograma abaixo:
•\tAté o 5º dia do mês: preparação do resumo de atividades pela Novale;
•\tAté o dia 10: conferência do resumo pela Contratante Exemplo;
•\tAté o dia 10: emissão e envio da nota fiscal pela Novale, respeitando a antecedência mínima de 5 dias em relação à data de pagamento;
•\tDia 20: realização do pagamento pela Contratante Exemplo.`;

test("mensagem de fluxo mensal vira 4 etapas com dia e tipo propostos (sem IA)", () => {
  const r = interpretarMensagem(MSG, { contratante: "Contratante Exemplo" });
  assert.deepEqual(r.propostas.map((p) => [p.dia, p.tipo, p.nome]), [
    [5, "interna", "Preparação do resumo de atividades pela Novale"],
    [10, "externa", "Conferência do resumo pela Contratante Exemplo"],
    [10, "interna", "Emissão e envio da nota fiscal pela Novale"],
    [20, "externa", "Realização do pagamento pela Contratante Exemplo"],
  ]);
  assert.match(r.propostas[2]!.observacao ?? "", /antecedência mínima de 5 dias/);
  assert.ok(r.avisos.some((a) => /sem data/.test(a)));
});

test("dia fora de 1–28 e dia útil geram aviso; texto sem datas não propõe nada", () => {
  const r = interpretarMensagem("Até o dia 31: fechar a folha pela Novale\nAté o 5º dia útil: enviar o relatório pela Novale");
  assert.equal(r.propostas.length, 1);
  assert.equal(r.propostas[0]!.dia, 5);
  assert.ok(r.avisos.some((a) => /dia 31/.test(a)));
  assert.ok(r.avisos.some((a) => /dia útil/.test(a)));
  const vazio = interpretarMensagem("Bom dia, tudo bem? Segue o contrato.");
  assert.equal(vazio.propostas.length, 0);
  assert.ok(vazio.avisos.length > 0);
});

const PARTES = { contratante: "Empresa Béta Indústria Ltda.", perfil: "T8" };
const tipoDe = (frase: string, partes: { contratante?: string; perfil?: string | null } = PARTES) =>
  interpretarMensagem(`Dia 10: ${frase}`, partes).propostas[0]!.tipo;

test("tipo pelo nome logo depois de pela/pelo: perfil é interna, contratante é externa", () => {
  assert.equal(tipoDe("envio pela T8"), "interna");
  assert.equal(tipoDe("pagamento pela Empresa Béta Indústria Ltda."), "externa");
  assert.equal(tipoDe("pagamento PELA EMPRESA BETA INDUSTRIA"), "externa", "acento, maiúsculas e sufixo");
  assert.equal(tipoDe("envio pela Alfa Tecnologia S.A.", { perfil: "Alfa Tecnologia Ltda." }), "interna");
  assert.equal(tipoDe("envio pelo Grupo Gama, ME", { contratante: "Grupo Gama EIRELI" }), "externa");
});

test("pela Novale e pela contratada são internas; pela contratante é externa; vale sem perfil", () => {
  for (const partes of [PARTES, { contratante: PARTES.contratante, perfil: null }]) {
    assert.equal(tipoDe("relatório pela Novale", partes), "interna");
    assert.equal(tipoDe("relatório pela contratada", partes), "interna");
    assert.equal(tipoDe("aprovação pela CONTRATANTE", partes), "externa");
  }
  assert.equal(tipoDe("envio pela T8", { contratante: PARTES.contratante, perfil: null }), null);
});

test("tipo em branco: nome curto, parecido, fora de pela/pelo, nenhum lado ou os dois", () => {
  for (const frase of [
    "envio pela T80", "envio pela T-8", "reunião na sala T-8 reservada", "envio pela Alfa", "pagamento pela Beta",
    "relatório da Novale", "reunião de acompanhamento", "a T8 envia o relatório", "aprovação pela contratante do envio pela T8",
  ]) assert.equal(tipoDe(frase), null, frase);
});
