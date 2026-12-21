// Pedidos à IA por dia (UTC), guardados no SQLite local para o limite valer depois de reiniciar o backend (D-88).
// Só conta o que saiu deste computador: pedidos feitos em outro lugar com a mesma chave não aparecem aqui.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ContadorDiario } from "./tipos-ia.js";

export function criarContadorSqlite(caminho: string): ContadorDiario & { fechar(): void } {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS uso_ia_diario (dia TEXT NOT NULL PRIMARY KEY, total INTEGER NOT NULL)");
  return {
    usados: (dia) => Number((db.prepare("SELECT total FROM uso_ia_diario WHERE dia = ?").get(dia) as { total: number } | undefined)?.total ?? 0),
    somar: (dia) => { db.prepare("INSERT INTO uso_ia_diario (dia, total) VALUES (?, 1) ON CONFLICT (dia) DO UPDATE SET total = total + 1").run(dia); },
    fechar: () => db.close(),
  };
}
