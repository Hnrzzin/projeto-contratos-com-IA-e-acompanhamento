import { Plus, ShieldCheck } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { chamar, ErroApi, useDados } from "../api/backend";
import { Carregando } from "../componentes/estados";
import { Botao, CabecalhoPagina, CelulaPrincipal, NotaContexto, Pagina, Tabela, Texto } from "../componentes/ui";

const TRILHA = "BASE DE ELABORAÇÃO";
const campo = "w-full rounded-[7px] border border-nv-btn-line bg-white px-3 py-2 text-[13px] text-nv-ink";

type Setor = { id: string; nome: string };
type Funcionario = { id: string; nome: string; email: string; cargo: string | null; setor: string | null; ativo: boolean; criadoEm: string };
type Empresa = { id: string; tipo: "contratante" | "novale"; nome: string; cnpj: string | null; endereco: string | null; representante: string | null; criadoEm: string };

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

function Rotulo({ texto, dica, children }: { texto: string; dica?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[12px] font-semibold text-nv-muted">
      {texto}
      {children}
      {dica && <span className="text-[11px] font-normal">{dica}</span>}
    </label>
  );
}

/** Painel de cadastro: campos, botão Salvar e mensagem de erro junto do botão. `aoSalvar` lança erro com a mensagem a mostrar. */
function PainelCadastro({ titulo, aoSalvar, aoFechar, children }: { titulo: string; aoSalvar: () => Promise<void>; aoFechar: () => void; children: ReactNode }) {
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setSalvando(true);
    try {
      await aoSalvar();
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  };
  return (
    <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4 rounded-[10px] border border-nv-line bg-white p-[18px]">
      <h2 className="text-[15px] font-semibold text-nv-ink">{titulo}</h2>
      <div className="flex flex-wrap gap-4">{children}</div>
      {erro && <p role="alert" className="rounded-[7px] bg-nv-rej-bg px-3 py-2 text-[13px] text-nv-rej-fg">{erro}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={salvando} className="inline-flex items-center rounded-[7px] bg-nv-primary px-4 py-[9px] text-[13px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" onClick={aoFechar} className="text-[13px] font-semibold text-nv-link">Cancelar</button>
      </div>
    </form>
  );
}

const botaoAdicionar = (rotulo: string, aoClicar: () => void) => (
  <button type="button" onClick={aoClicar} className="inline-flex items-center gap-2 rounded-[7px] bg-nv-primary px-3 py-2 text-[12px] font-semibold text-white hover:brightness-110">
    <Plus size={14} aria-hidden="true" />
    {rotulo}
  </button>
);

export function Empresas() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<Empresa[]>("/adm/empresas?tipo=contratante", versao);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [ok, setOk] = useState("");
  if (!dados) return <Carregando erro={erro?.message ?? null} />;
  const fechar = () => { setAberto(false); setNome(""); setCnpj(""); };
  const salvar = async () => {
    if (!nome.trim()) throw new Error("Informe o nome da empresa.");
    try {
      await chamar("/adm/empresas", { metodo: "POST", corpo: { tipo: "contratante", nome, cnpj: cnpj || undefined } });
    } catch (e) {
      throw new Error((e as ErroApi).message);
    }
    setOk(`Empresa "${nome.trim()}" adicionada.`);
    fechar();
    setVersao((v) => v + 1);
  };
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Empresas" subtitulo="Empresas contratantes. Ao importar ou elaborar um contrato, você pode escolher uma delas." acao={!aberto ? botaoAdicionar("Adicionar empresa", () => { setOk(""); setAberto(true); }) : undefined} />
      {ok && <p role="status" className="rounded-[7px] bg-nv-ok-bg px-3 py-2 text-[12px] font-semibold text-nv-ok-fg">{ok}</p>}
      {aberto && (
        <PainelCadastro titulo="Nova empresa contratante" aoSalvar={salvar} aoFechar={fechar}>
          <Rotulo texto="Nome da empresa *"><input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} autoFocus /></Rotulo>
          <Rotulo texto="CNPJ" dica="Opcional. Pode digitar só os números."><input className={campo} value={cnpj} onChange={(e) => setCnpj(e.target.value)} maxLength={30} inputMode="numeric" /></Rotulo>
        </PainelCadastro>
      )}
      <Tabela
        titulo="Empresas cadastradas"
        vazio="Nenhuma empresa cadastrada.."
        contagem={`${dados.length} ${dados.length === 1 ? "registro" : "registros"}`}
        linhas={dados}
        colunas={[
          { rotulo: "EMPRESA", celula: (e) => <CelulaPrincipal titulo={e.nome} /> },
          { rotulo: "CNPJ", largura: 220, celula: (e) => <Texto>{e.cnpj ?? "Não informado"}</Texto> },
          { rotulo: "CADASTRO", largura: 120, celula: (e) => <Texto>{dataCurta(e.criadoEm)}</Texto> },
        ]}
      />
    </Pagina>
  );
}

export function Funcionarios() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<Funcionario[]>("/adm/funcionarios", versao);
  const { dados: setores } = useDados<Setor[]>("/adm/setores");
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [cargo, setCargo] = useState("");
  const [setorId, setSetorId] = useState("");
  const [ok, setOk] = useState("");
  if (!dados) return <Carregando erro={erro?.message ?? null} />;
  const fechar = () => { setAberto(false); setNome(""); setEmail(""); setCargo(""); setSetorId(""); };
  const salvar = async () => {
    if (!nome.trim()) throw new Error("Informe o nome do funcionário.");
    if (!email.includes("@")) throw new Error("Informe um e-mail válido.");
    try {
      await chamar("/adm/funcionarios", { metodo: "POST", corpo: { nome, email, cargo: cargo || undefined, setorId: setorId || undefined } });
    } catch (e) {
      throw new Error((e as ErroApi).message);
    }
    setOk(`${nome.trim()} foi adicionado(a). Para entrar, use o e-mail cadastrado na tela "Sou funcionário".`);
    fechar();
    setVersao((v) => v + 1);
  };
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Funcionários" subtitulo="Pessoas da Novale que recebem etapas e acompanham contratos." acao={!aberto ? botaoAdicionar("Adicionar funcionário", () => { setOk(""); setAberto(true); }) : undefined} />
      {ok && <p role="status" className="rounded-[7px] bg-nv-ok-bg px-3 py-2 text-[12px] font-semibold text-nv-ok-fg">{ok}</p>}
      {aberto && (
        <PainelCadastro titulo="Novo funcionário" aoSalvar={salvar} aoFechar={fechar}>
          <Rotulo texto="Nome *"><input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoFocus /></Rotulo>
          <Rotulo texto="E-mail *" dica="É com ele que a pessoa entra no sistema."><input type="email" className={campo} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} /></Rotulo>
          <Rotulo texto="Setor">
            <select className={campo} value={setorId} onChange={(e) => setSetorId(e.target.value)}>
              <option value="">Sem setor</option>
              {(setores ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </Rotulo>
          <Rotulo texto="Cargo ou função"><input className={campo} value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={80} /></Rotulo>
        </PainelCadastro>
      )}
      <Tabela
        titulo="Funcionários cadastrados"
        vazio="Nenhum funcionário cadastrado.."
        contagem={`${dados.length} ${dados.length === 1 ? "registro" : "registros"}`}
        linhas={dados}
        colunas={[
          { rotulo: "NOME", celula: (f) => <CelulaPrincipal titulo={f.nome} codigo={f.email} /> },
          { rotulo: "SETOR", largura: 170, celula: (f) => <Texto>{f.setor ?? "—"}</Texto> },
          { rotulo: "CARGO OU FUNÇÃO", largura: 220, celula: (f) => <Texto>{f.cargo ?? "—"}</Texto> },
          { rotulo: "CADASTRO", largura: 110, celula: (f) => <Texto>{dataCurta(f.criadoEm)}</Texto> },
        ]}
      />
      <NotaContexto icone={ShieldCheck} titulo="Responsáveis no histórico" texto="O vínculo com um responsável ajuda a identificar quem acompanha cada elaboração." acao={<Botao variante="secundario" para="/elaboracao/historico">Consultar histórico</Botao>} />
    </Pagina>
  );
}

function Perfil({ titulo, linhas }: { titulo: string; linhas: [string, string][] }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[11px] border border-nv-line bg-white">
      <h2 className="px-[18px] py-[14px] text-[16px] leading-[23px] font-semibold text-nv-ink">{titulo}</h2>
      {linhas.map(([rotulo, valor]): ReactNode => (
        <div key={rotulo} className="flex items-center gap-[10px] border-t border-nv-line px-[18px] py-[13px]">
          <span className="flex-1 text-[12px] leading-[17px] font-medium text-nv-muted">{rotulo}</span>
          <span className="text-[13px] leading-[19px] font-semibold text-nv-ink">{valor}</span>
        </div>
      ))}
    </section>
  );
}

export function Configuracoes() {
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useDados<Empresa[]>("/adm/empresas?tipo=novale", versao);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [endereco, setEndereco] = useState("");
  const [representante, setRepresentante] = useState("");
  const [ok, setOk] = useState("");
  if (!dados) return <Carregando erro={erro?.message ?? null} />;
  const fechar = () => { setAberto(false); setNome(""); setCnpj(""); setEndereco(""); setRepresentante(""); };
  const salvar = async () => {
    if (!nome.trim()) throw new Error("Informe o nome da empresa.");
    if (!cnpj.trim()) throw new Error("Informe o CNPJ da empresa.");
    try {
      await chamar("/adm/empresas", { metodo: "POST", corpo: { tipo: "novale", nome, cnpj, endereco: endereco || undefined, representante: representante || undefined } });
    } catch (e) {
      throw new Error((e as ErroApi).message);
    }
    setOk(`Perfil "${nome.trim()}" adicionado.`);
    fechar();
    setVersao((v) => v + 1);
  };
  return (
    <Pagina>
      <CabecalhoPagina trilha={TRILHA} titulo="Configurações" subtitulo="Perfis da Novale (cada CNPJ do grupo) e perfil administrativo." acao={!aberto ? botaoAdicionar("Adicionar perfil da Novale", () => { setOk(""); setAberto(true); }) : undefined} />
      {ok && <p role="status" className="rounded-[7px] bg-nv-ok-bg px-3 py-2 text-[12px] font-semibold text-nv-ok-fg">{ok}</p>}
      {aberto && (
        <PainelCadastro titulo="Novo perfil da Novale" aoSalvar={salvar} aoFechar={fechar}>
          <Rotulo texto="Nome da empresa *"><input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} autoFocus /></Rotulo>
          <Rotulo texto="CNPJ *"><input className={campo} value={cnpj} onChange={(e) => setCnpj(e.target.value)} maxLength={30} inputMode="numeric" /></Rotulo>
          <Rotulo texto="Endereço"><input className={campo} value={endereco} onChange={(e) => setEndereco(e.target.value)} maxLength={300} /></Rotulo>
          <Rotulo texto="Representante legal"><input className={campo} value={representante} onChange={(e) => setRepresentante(e.target.value)} maxLength={200} /></Rotulo>
        </PainelCadastro>
      )}
      <Tabela
        titulo="Perfis da Novale (contratada)"
        vazio="Nenhum perfil da Novale cadastrado."
        contagem={`${dados.length} ${dados.length === 1 ? "perfil" : "perfis"}`}
        linhas={dados}
        colunas={[
          { rotulo: "EMPRESA", celula: (e) => <CelulaPrincipal titulo={e.nome} codigo={e.representante ? `Representante: ${e.representante}` : undefined} /> },
          { rotulo: "CNPJ", largura: 200, celula: (e) => <Texto>{e.cnpj ?? "—"}</Texto> },
          { rotulo: "ENDEREÇO", largura: 280, celula: (e) => <Texto>{e.endereco ?? "—"}</Texto> },
        ]}
      />
      <div className="flex w-full items-start gap-4">
        <Perfil titulo="Perfil administrativo" linhas={[["Nome exibido", "Administrador"], ["Função", "Administração"], ["Organização", "Novale"]]} />
        <Perfil titulo="Ambiente" linhas={[["Produto", "Novale Contratos"], ["Ambiente", "Interno"], ["Idioma da interface", "Português (Brasil)"]]} />
      </div>
    </Pagina>
  );
}
