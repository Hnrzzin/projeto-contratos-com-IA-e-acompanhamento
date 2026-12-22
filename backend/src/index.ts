import { fileURLToPath } from "node:url";
import { criarApp } from "./app.js";
import { configDoAmbiente, criarCadastroPostgrest, criarGatewaySupabase } from "./auth/supabase.js";
import { criarBancoSqlite } from "./banco-sqlite.js";
import { criarContadorSqlite } from "./ia/contador-sqlite.js";
import { criarServicoDados, provedorDoAmbiente } from "./ia/servico.js";
import { criarRepositorioAcomp } from "./acompanhamento/supabase-acomp.js";
import { criarRepositorioEnvio } from "./envio/supabase-envio.js";
import { criarRepositorioGestao } from "./gestao/supabase-gestao.js";
import { criarRepositorioCadastros } from "./cadastros/supabase-cadastros.js";
import { criarFontesConferencia } from "./conferencia/supabase-conferencia.js";
import { criarArmazenamentoSupabase, criarRepositorioPostgrest } from "./empresa/supabase-empresa.js";

const porta = Number(process.env.PORTA ?? "3000");
// D-39: CAMINHO_BANCO. Sem valor, usa um arquivo local dentro de backend/ (ignorado pelo git).
const caminhoBanco = process.env.CAMINHO_BANCO || fileURLToPath(new URL("../dados/contratos.db", import.meta.url));
// T-028: as rotas /auth só existem se as três variáveis do Supabase estiverem no ambiente do processo (D-45).
const cfgSupabase = configDoAmbiente();
const auth = cfgSupabase ? { gateway: criarGatewaySupabase(cfgSupabase), cadastro: criarCadastroPostgrest(cfgSupabase) } : undefined;
const empresa = cfgSupabase ? { repositorio: criarRepositorioPostgrest(cfgSupabase), armazenamento: criarArmazenamentoSupabase(cfgSupabase) } : undefined;
const gestao = cfgSupabase ? { repositorio: criarRepositorioGestao(cfgSupabase) } : undefined;
const envio = cfgSupabase ? { repositorio: criarRepositorioEnvio(cfgSupabase) } : undefined;
const acomp = cfgSupabase ? { repositorio: criarRepositorioAcomp(cfgSupabase) } : undefined;
const cadastros = cfgSupabase ? { repositorio: criarRepositorioCadastros(cfgSupabase) } : undefined;
// Sem as variáveis do Supabase não há login: só sobe assim se isso for pedido de propósito.
if (!auth && process.env.PERMITIR_SEM_LOGIN !== "1") {
  console.error("Backend não iniciado: defina SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY (ou PERMITIR_SEM_LOGIN=1 só para uso local sem dados reais).");
  process.exit(1);
}
const banco = criarBancoSqlite(caminhoBanco);
const provedorIA = provedorDoAmbiente(process.env, (e) => console.log(JSON.stringify({ evento: "uso_ia", ...e })), criarContadorSqlite(caminhoBanco));
const app = criarApp(banco, true, auth, empresa, gestao, envio, acomp, criarServicoDados(provedorIA, { enviarDocumentos: process.env.IA_DOCUMENTOS === "1", lerAnexos: banco.lerAnexos }), cadastros, cfgSupabase ? criarFontesConferencia(cfgSupabase) : undefined);
app.log.info({ ia: provedorIA.nome }, "IA do contrato");
if (!auth) app.log.warn("Login desligado (PERMITIR_SEM_LOGIN=1).");

try {
  await app.listen({ port: porta, host: "127.0.0.1" });
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}
