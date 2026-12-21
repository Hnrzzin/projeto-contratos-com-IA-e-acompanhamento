// Melhoria 7: prazos em iCalendar (RFC 5545). Só nome da etapa, módulo e código do contrato: nada de conteúdo de contrato.
import type { EtapaAberta } from "./tipos-acomp.js";

const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Linhas com mais de 75 bytes são dobradas (CRLF + espaço), sem cortar caractere multibyte. */
function dobrar(linha: string): string {
  if (Buffer.byteLength(linha) <= 75) return linha;
  const partes: string[] = [];
  let atual = "";
  for (const ch of linha) {
    if (Buffer.byteLength(atual + ch) > (partes.length === 0 ? 75 : 74)) { partes.push(atual); atual = ""; }
    atual += ch;
  }
  partes.push(atual);
  return partes.join("\r\n ");
}

export function montarICS(etapas: EtapaAberta[], agoraMs: number, titulo: string): string {
  const carimbo = new Date(agoraMs).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dia = (iso: string) => iso.replace(/-/g, "");
  const proximo = (iso: string) => dia(new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10));
  const linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Novale//Contratos com IA//PT", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(titulo)}`];
  for (const e of etapas) {
    if (e.concluida || !e.prazo) continue;
    linhas.push(
      "BEGIN:VEVENT", `UID:${e.id}@contratos.novale`, `DTSTAMP:${carimbo}`,
      `DTSTART;VALUE=DATE:${dia(e.prazo)}`, `DTEND;VALUE=DATE:${proximo(e.prazo)}`,
      `SUMMARY:${esc(`${e.contrato} · ${e.nome}`)}`,
      `DESCRIPTION:${esc(`${e.moduloNome}${e.responsavel?.nome ? ` · responsável: ${e.responsavel.nome}` : ""}${e.tipo === "externa" ? " · depende da empresa" : ""}`)}`,
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");
  return linhas.map(dobrar).join("\r\n") + "\r\n";
}
