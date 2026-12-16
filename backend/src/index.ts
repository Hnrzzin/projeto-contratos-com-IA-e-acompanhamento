import { fileURLToPath } from "node:url";
import { criarApp } from "./app.js";
import { criarBancoSqlite } from "./banco-sqlite.js";

const porta = Number(process.env.PORTA ?? "3000");
// D-39: CAMINHO_BANCO. Sem valor, usa um arquivo local dentro de backend/ (ignorado pelo git).
const caminhoBanco = process.env.CAMINHO_BANCO || fileURLToPath(new URL("../dados/contratos.db", import.meta.url));
const app = criarApp(criarBancoSqlite(caminhoBanco), true);

try {
  await app.listen({ port: porta, host: "127.0.0.1" });
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}
