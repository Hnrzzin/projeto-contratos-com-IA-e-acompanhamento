// Cópia consistente do banco local da elaboração (VACUUM INTO) + integrity_check da cópia. Só lê o original; pode rodar com o backend ligado.
// Uso: node scripts/copiar-banco.mjs [caminho-do-banco] [pasta-de-destino]   (padrões: dados/contratos.db e dados/copias)
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const origem = process.argv[2] ?? "dados/contratos.db";
const pasta = process.argv[3] ?? "dados/copias";
if (!existsSync(origem)) { console.error(`Banco não encontrado: ${origem}`); process.exit(1); }
mkdirSync(pasta, { recursive: true });
const destino = join(pasta, `contratos-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);

const db = new DatabaseSync(origem);
db.exec("PRAGMA busy_timeout = 5000");
db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
db.close();

const copia = new DatabaseSync(destino, { readOnly: true });
const [r] = copia.prepare("PRAGMA integrity_check").all();
const contratos = copia.prepare("SELECT count(*) AS n FROM contratos").get().n;
copia.close();
if (r.integrity_check !== "ok") { console.error(`Cópia com problema: ${r.integrity_check}`); process.exit(2); }
console.log(`Cópia ok: ${destino} (${contratos} contratos, integrity_check ok)`);
