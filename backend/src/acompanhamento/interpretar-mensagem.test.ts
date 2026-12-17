import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretarMensagem } from "./interpretar-mensagem.js";

const MSG = `Após alinhamento, elaboramos uma proposta para o fluxo mensal de faturamento e pagamento, conforme cronograma abaixo:
•\tAté o 3º dia do mês: disponibilização do relatório de usuários pela Novale;
•\tAté o dia 8: análise e aprovação do relatório pela Century;
•\tAté o dia 8: emissão e envio da nota fiscal pela Novale, respeitando a antecedência mínima de 7 dias em relação à data de pagamento;
•\tDia 15: realização do pagamento pela Century.`;

test("mensagem de fluxo mensal vira 4 etapas com dia e tipo propostos (sem IA)", () => {
  const r = interpretarMensagem(MSG);
  assert.deepEqual(r.propostas.map((p) => [p.dia, p.tipo, p.nome]), [
    [3, "interna", "Disponibilização do relatório de usuários pela Novale"],
    [8, "externa", "Análise e aprovação do relatório pela Century"],
    [8, "interna", "Emissão e envio da nota fiscal pela Novale"],
    [15, "externa", "Realização do pagamento pela Century"],
  ]);
  assert.match(r.propostas[2]!.observacao ?? "", /antecedência mínima de 7 dias/);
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
