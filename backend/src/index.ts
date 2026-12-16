import { fileURLToPath } from "node:url";
import { criarApp } from "./app.js";
import { configDoAmbiente, criarCadastroPostgrest, criarGatewaySupabase } from "./auth/supabase.js";
import { criarBancoSqlite } from "./banco-sqlite.js";

const porta = Number(process.env.PORTA ?? "3000");
// D-39: CAMINHO_BANCO. Sem valor, usa um arquivo local dentro de backend/ (ignorado pelo git).
const caminhoBanco = process.env.CAMINHO_BANCO || fileURLToPath(new URL("../dados/contratos.db", import.meta.url));
// T-028: as rotas /auth só existem se as três variáveis do Supabase estiverem no ambiente do processo (D-45).
const cfgSupabase = configDoAmbiente();
const auth = cfgSupabase ? { gateway: criarGatewaySupabase(cfgSupabase), cadastro: criarCadastroPostgrest(cfgSupabase) } : undefined;
const app = criarApp(criarBancoSqlite(caminhoBanco), true, auth);
if (!auth) app.log.warn("Login desligado: defina URL_SUPABASE, CHAVE_PUBLICA_SUPABASE e CHAVE_SERVICO_SUPABASE no ambiente.");

try {
  await app.listen({ port: porta, host: "127.0.0.1" });
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}
