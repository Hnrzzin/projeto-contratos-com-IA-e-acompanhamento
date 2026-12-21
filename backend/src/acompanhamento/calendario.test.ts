import assert from "node:assert/strict";
import { test } from "node:test";
import { montarICS } from "./calendario.js";
import type { EtapaAberta } from "./tipos-acomp.js";

const AGORA = Date.parse("2026-12-21T12:00:00Z");
const e = (id: string, prazo: string | null, extra: Partial<EtapaAberta> = {}): EtapaAberta =>
  ({ id, prazo, contrato: "CTR-001", moduloNumero: 1, moduloNome: "Módulo", nome: "Entregar relatório", tipo: "interna", recorrencia: "nenhuma", serieId: null, concluida: false, responsavel: { id: "f", nome: "Fulana" }, ultimaCobranca: null, ...extra }) as EtapaAberta;

test("ics: evento de dia inteiro por etapa aberta com prazo; concluída e sem prazo ficam de fora", () => {
  const ics = montarICS([e("a", "2026-12-31"), e("b", null), e("c", "2026-12-30", { concluida: true })], AGORA, "Prazos");
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n/);
  assert.match(ics, /UID:a@contratos\.novale/);
  assert.match(ics, /SUMMARY:CTR-001 · Entregar relatório/);
  assert.match(ics, /DTSTAMP:20261221T120000Z/);
});

test("ics: escapa vírgula, ponto e vírgula e quebra de linha; dobra linha longa sem passar de 75 bytes", () => {
  const ics = montarICS([e("a", "2026-12-31", { nome: "A, B; C\nD " + "ç".repeat(60) })], AGORA, "T");
  assert.match(ics, /SUMMARY:CTR-001 · A\\, B\\; C\\nD /);
  for (const l of ics.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75, `linha longa: ${l.length}`);
  assert.ok(ics.replace(/\r\n /g, "").includes("ç".repeat(60)), "desdobrado, o texto volta inteiro");
});
