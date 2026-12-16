// Dados de simulação mais realistas (TODOS FICTÍCIOS) para testar o fluxo completo e a IA simulada.
// Só roda contra o projeto de TESTES do Supabase. Idempotente. Nomes de variáveis (valores só no ambiente do processo):
//   SUPABASE_URL, SUPABASE_SECRET_KEY, ADM_EMAIL, ADM_SENHA (conta de teste), BACKEND_URL (padrão http://127.0.0.1:3100), CAMINHO_BANCO (opcional)
// Pré-requisito: `npm run build` e um backend com as variáveis do Supabase rodando em BACKEND_URL, usando o mesmo banco SQLite.
import { fileURLToPath } from "node:url";
import { criarBancoSqlite } from "../dist/banco-sqlite.js";

const URL_SB = process.env.SUPABASE_URL ?? "";
if (!URL_SB.includes("pacitcujuzecjerzpjgt")) throw new Error("Recusado: este script só roda no projeto de testes (Contrato-Testes).");
const SEC = process.env.SUPABASE_SECRET_KEY;
const BASE = process.env.BACKEND_URL ?? "http://127.0.0.1:3100";
const CAMINHO = process.env.CAMINHO_BANCO || fileURLToPath(new URL("../dados/contratos.db", import.meta.url));
const H = { apikey: SEC, Authorization: `Bearer ${SEC}`, "Content-Type": "application/json" };
const sb = (p, init = {}) => fetch(`${URL_SB}/rest/v1${p}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
const dia = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

const C = (numero, titulo, texto) => ({ numero, titulo, texto, estado: "Aprovada" });
const AURORA = {
  titulo: "Contrato de desenvolvimento e licenciamento de plataforma digital",
  empresa: "Aurora Eletrônicos da Amazônia Ltda.",
  responsavel: "Ana Ribeiro",
  pedido: "Preciso do contrato de desenvolvimento e licenciamento da plataforma do programa de pontos para instaladores da Aurora Eletrônicos da Amazônia Ltda. São 6 módulos, valor total de R$ 480.000,00 pagos em 4 parcelas. Representante: Marcos Tavares. O escopo está no documento de requisitos enviado por e-mail.",
  clausulas: [
    C("01", "Objeto e escopo", "Constitui objeto deste Contrato o desenvolvimento, a implantação e a disponibilização, pela CONTRATADA à CONTRATANTE, da plataforma do Programa de Pontos para Instaladores, nas modalidades de aplicação web responsiva e aplicativos móveis para Android e iOS.\nO escopo funcional é o definido no documento de requisitos enviado pela CONTRATANTE por e-mail, que constitui a referência principal.\nAlterações de escopo só produzem efeito se aprovadas por escrito pelos responsáveis das partes e podem implicar revisão de prazo e valor."),
    C("02", "Prazo, entregas e aceite", "A plataforma é entregue em 6 (seis) módulos, conforme o cronograma do Anexo II.\nA CONTRATANTE valida cada módulo em até 5 (cinco) dias úteis da entrega; o silêncio no prazo equivale ao aceite.\nAtrasos causados pela CONTRATANTE suspendem as datas subsequentes por período equivalente."),
    C("03", "Preço e forma de pagamento", "O preço total da implantação é de R$ 480.000,00, pago em 4 (quatro) parcelas, conforme o calendário do Anexo II.\nA nota fiscal é emitida com antecedência mínima de 7 (sete) dias em relação à data de pagamento.\nO atraso no pagamento sujeita a CONTRATANTE a multa de 2% e juros de 1% ao mês."),
    C("04", "Obrigações da contratada", "A CONTRATADA executa o objeto com diligência técnica, mantém equipe qualificada e informa à CONTRATANTE, de imediato, riscos e atrasos de que tiver conhecimento.\nA CONTRATADA disponibiliza ambientes de homologação e de produção e relatório mensal de usuários até o 3º dia de cada mês."),
    C("05", "Obrigações da contratante", "A CONTRATANTE fornece informações, acessos e validações nos prazos acordados e designa um responsável para decisões do projeto.\nA análise e a aprovação do relatório mensal de usuários ocorrem até o dia 8 de cada mês; o pagamento é feito no dia 15."),
    C("06", "Disponibilidade e nível de serviço", "A CONTRATADA garante disponibilidade mensal de 99,5% da plataforma em produção, exceto janelas de manutenção comunicadas com 48 horas de antecedência.\nIncidentes críticos são atendidos em até 4 (quatro) horas úteis."),
    C("07", "Proteção de dados pessoais", "As partes cumprem a Lei Geral de Proteção de Dados. A CONTRATANTE é controladora dos dados dos instaladores e a CONTRATADA é operadora, tratando-os somente conforme as instruções da CONTRATANTE.\nA CONTRATADA mantém backups diários e notifica a CONTRATANTE sobre incidente de segurança em até 48 horas."),
    C("08", "Propriedade intelectual e confidencialidade", "Os dados e conteúdos da CONTRATANTE permanecem de sua titularidade. O código-fonte e a tecnologia da plataforma permanecem de titularidade da CONTRATADA, que concede licença de uso à CONTRATANTE durante a vigência.\nAs partes mantêm sigilo sobre as informações confidenciais trocadas, por 5 (cinco) anos após o término do contrato."),
    C("09", "Vigência, rescisão e foro", "O contrato vigora por 12 (doze) meses a partir da assinatura, renovável por acordo escrito.\nQualquer parte pode rescindir o contrato por descumprimento não sanado em 15 (quinze) dias após notificação.\nFica eleito o foro da comarca de São José dos Campos/SP."),
  ],
};
const DELTA = {
  titulo: "Contrato de prestação de serviços de suporte técnico",
  empresa: "Delta Comércio de Eletrônicos S.A.",
  responsavel: "Rafael Lima",
  pedido: "Contrato de suporte técnico e evolução da plataforma de atendimento da Delta Comércio de Eletrônicos S.A. São 4 módulos, valor total de R$ 240.000,00 em 4 parcelas. Representante: Patrícia Mendes.",
  clausulas: [
    C("01", "Objeto e escopo", "Constitui objeto deste Contrato a prestação, pela CONTRATADA, de serviços de suporte técnico e evolução da plataforma de atendimento da CONTRATANTE, conforme o escopo do Anexo I.\nServiços fora do escopo dependem de proposta aprovada por escrito."),
    C("02", "Prazo, entregas e aceite", "As entregas seguem o cronograma do Anexo II e são validadas pela CONTRATANTE em até 5 (cinco) dias úteis; o silêncio no prazo equivale ao aceite."),
    C("03", "Preço e forma de pagamento", "O preço total é de R$ 240.000,00, em 4 (quatro) parcelas, conforme o Anexo II.\nA nota fiscal é emitida com antecedência mínima de 7 (sete) dias em relação ao pagamento."),
    C("04", "Obrigações das partes", "A CONTRATADA presta os serviços com diligência e informa riscos e atrasos. A CONTRATANTE fornece acessos, informações e validações no prazo e designa um responsável."),
    C("05", "Confidencialidade e proteção de dados", "As partes mantêm sigilo sobre as informações trocadas e cumprem a legislação de proteção de dados pessoais."),
    C("06", "Vigência, rescisão e foro", "O contrato vigora por 12 (doze) meses. A rescisão por descumprimento exige notificação e prazo de 15 (quinze) dias para correção.\nFica eleito o foro da comarca de São José dos Campos/SP."),
  ],
};
const FUNCIONARIOS = [
  ["Mariana Souza", "mariana.souza@exemplo.invalid", "Desenvolvimento", "Desenvolvedora sênior"],
  ["Rafael Lima", "rafael.lima@exemplo.invalid", "Desenvolvimento", "Desenvolvedor"],
  ["Camila Rocha", "camila.rocha@exemplo.invalid", "Financeiro", "Analista financeira"],
  ["Bruno Alves", "bruno.alves@exemplo.invalid", "Comercial", "Gerente de contas"],
  ["Larissa Nunes", "larissa.nunes@exemplo.invalid", "Suporte", "Analista de suporte"],
];

async function http(m, u, { tok, body, raw, nome } = {}) {
  const h = {};
  if (tok) h.authorization = `Bearer ${tok}`;
  let b;
  if (raw) { h["content-type"] = "application/pdf"; h["x-nome-arquivo"] = encodeURIComponent(nome); b = raw; }
  else if (body !== undefined) { h["content-type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(BASE + u, { method: m, headers: h, body: b });
  const buf = Buffer.from(await r.arrayBuffer());
  let j = null; try { j = JSON.parse(buf.toString()); } catch {}
  if (!r.ok) throw new Error(`${m} ${u} -> ${r.status} ${j?.erro ?? ""}`);
  return { j, buf };
}

// 1) Contratos no banco da elaboração (SQLite), já aprovados internamente.
const banco = criarBancoSqlite(CAMINHO);
async function garantirContrato(d) {
  const ja = (await banco.listarContratos()).find((c) => c.titulo === d.titulo && c.empresa === d.empresa);
  if (ja) return ja.codigo;
  const c = await banco.criarContrato({
    titulo: d.titulo, empresa: d.empresa, responsavel: d.responsavel, etapa: "revisao", elaboracao: "Em revisão", clausulas: d.clausulas,
    mensagens: [
      { papel: "usuario", autor: d.responsavel, hora: "09:12", texto: d.pedido },
      { papel: "assistente", autor: "Assistente Novale", hora: "09:13", texto: "Preparei a minuta com as cláusulas de objeto, prazo, preço, obrigações, nível de serviço, dados, propriedade intelectual e vigência. Revise as cláusulas no painel ao lado." },
    ],
  });
  await banco.avancarEtapa(c.codigo); // todas aprovadas -> Aprovada internamente
  return c.codigo;
}
const codAurora = await garantirContrato(AURORA);
const codDelta = await garantirContrato(DELTA);
banco.fechar();
console.log("Contratos na elaboração:", codAurora, "(pronto para testar o envio e a IA) e", codDelta, "(fluxo completo)");

// 2) Funcionários fictícios (sem login) e setores no Supabase de testes.
await sb("/setores?on_conflict=nome", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify([...new Set(FUNCIONARIOS.map((f) => ({ nome: f[2] })).map((s) => s.nome))].map((nome) => ({ nome }))) });
const setores = await (await sb("/setores?select=id,nome")).json();
await sb("/funcionarios?on_conflict=email", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(FUNCIONARIOS.map(([nome, email, setor, cargo]) => ({ nome, email, cargo, setor_id: setores.find((s) => s.nome === setor)?.id }))) });

// 3) Delta: fluxo completo (PDF → link → assinado da empresa → confirmação → IA monta o acompanhamento → delegação).
const adm = (await http("POST", "/auth/adm/entrar", { body: { email: process.env.ADM_EMAIL, senha: process.env.ADM_SENHA } })).j.accessToken;
const ac = await http("GET", `/adm/contratos/${codDelta}/acompanhamento`, { tok: adm });
if (ac.j.gerado) console.log("Delta já está montado; nada a fazer.");
else {
  const pdf = (await http("GET", `/adm/contratos/${codDelta}/pdf-gerado`, { tok: adm })).buf;
  await http("PUT", `/adm/contratos/${codDelta}/pdf`, { tok: adm, raw: pdf, nome: "Contrato suporte tecnico - Delta - v1.pdf" });
  const link = (await http("POST", `/adm/contratos/${codDelta}/link`, { tok: adm, body: {} })).j.caminho;
  const assinado = Buffer.concat([pdf, Buffer.from("\n% assinado (simulacao)\n")]);
  await fetch(`${BASE}${link}/assinado`, { method: "POST", headers: { "content-type": "application/pdf", "x-nome-arquivo": encodeURIComponent("Contrato suporte tecnico - Delta - assinado.pdf") }, body: assinado }).then((r) => { if (!r.ok) throw new Error(`assinado -> ${r.status}`); });
  await http("POST", `/adm/contratos/${codDelta}/assinaturas-completas`, { tok: adm, body: {} });
  await http("POST", `/adm/contratos/${codDelta}/acompanhamento/gerar`, { tok: adm, body: {} });
  const { etapas, funcionarios } = (await http("GET", `/adm/contratos/${codDelta}/acompanhamento`, { tok: adm })).j;
  const quem = (n) => funcionarios.find((f) => f.nome.startsWith(n))?.id;
  const por = (inicio, mod) => etapas.filter((e) => e.nome.startsWith(inicio) && (mod === undefined || e.moduloNumero === mod)).sort((a, b) => a.prazo.localeCompare(b.prazo));
  const dele = (e, n) => http("PUT", `/adm/etapas/${e.id}/responsavel`, { tok: adm, body: { funcionarioId: quem(n) } });
  const concluir = (e, prazo) => sb(`/etapas?id=eq.${e.id}`, { method: "PATCH", body: JSON.stringify({ prazo, concluida: true, concluida_em: new Date().toISOString() }) });
  const prazo = (e, p) => sb(`/etapas?id=eq.${e.id}`, { method: "PATCH", body: JSON.stringify({ prazo: p }) });
  // módulos 1 e 2: desenvolvimento com Mariana/Rafael; validação externa com Bruno
  const dev1 = por("Desenvolver", 1)[0], val1 = por("Validação", 1)[0], dev2 = por("Desenvolver", 2)[0], val2 = por("Validação", 2)[0], dev3 = por("Desenvolver", 3)[0];
  await dele(dev1, "Mariana"); await dele(val1, "Bruno"); await dele(dev2, "Rafael"); await dele(val2, "Bruno"); await dele(dev3, "Mariana");
  await concluir(dev1, dia(-20)); await concluir(val1, dia(-14));
  await prazo(dev2, dia(-2)); await prazo(val2, dia(3)); await prazo(dev3, dia(12));
  // rotina mensal: relatório e nota fiscal com Camila (nota) e Larissa (relatório); aprovação e pagamento externos com Bruno
  const rel = por("Disponibilizar")[0], apr = por("Análise")[0], nf = por("Emitir")[0], pag = por("Pagamento")[0];
  await dele(rel, "Larissa"); await dele(apr, "Bruno"); await dele(nf, "Camila"); await dele(pag, "Camila");
  await prazo(rel, dia(2)); await prazo(pag, dia(-1));
  await http("POST", `/adm/etapas/${pag.id}/cobranca`, { tok: adm, body: {} });
  console.log("Delta montado: assinado recebido, acompanhamento gerado e delegado; há etapas concluídas, uma atrasada, uma externa atrasada com cobrança e prazos próximos.");
}
console.log("Pronto.");
