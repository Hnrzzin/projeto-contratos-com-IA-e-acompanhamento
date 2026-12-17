# Migrações Postgres (T-027, D-74)

Somente Postgres/Supabase (usam `auth.users`, RLS e funções do Supabase). Separadas de `../migracoes/` (SQLite, usado nos testes locais).

## Ordem
1. `20261216000001_tabelas_base.sql`
2. `20261216000002_politicas_acesso.sql`
3. `20261216000003_corrige_gatilho_etapas_servico.sql` (A-28: USAGE no schema `privado` e EXECUTE em `eh_adm()` para a chave de serviço; criada na T-031, **aplicada só em Contrato-Testes; produção aguarda autorização**)
4. `20261216000004_origem_codigo_contrato.sql` (campo `origem_codigo` para o espelho do contrato; **só Contrato-Testes; produção aguarda autorização**)
5. `20261216000005_acompanhamento_delegacao.sql` (tipo/repetição das etapas, cobranças, confirmação das assinaturas; **só Contrato-Testes; produção aguarda autorização**)
6. `20261217000007_dados_empresa_novale.sql` (endereço e representante em `empresas`, para os perfis da Novale; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261217000007_reverter.sql`)
7. `testes/isolamento.sql` (termina em ROLLBACK; exige tabelas vazias; só no projeto de testes)

## Reversão
`reverter/20261216000005_reverter.sql`, `reverter/20261216000004_reverter.sql`, `reverter/20261216000003_reverter.sql`, `reverter/20261216000002_reverter.sql` (retira acesso, mantém dados) e depois `reverter/20261216000001_reverter.sql` (apaga tabelas; só no projeto de testes). Em produção, reverter = nova migração corretiva.

## Como executar (só em “Contrato-Testes”)
- **Conector Supabase da sessão do Claude:** `apply_migration` com o conteúdo de cada arquivo e `execute_sql` com o teste, informando o `project_id` do projeto de testes. Não usa chave nem senha.
- **Cliente SQL com conexão direta** (psql ou equivalente): variável `URL_POSTGRES_TESTES` (nome proposto; valor só no ambiente do processo, nunca em arquivo versionado).

Nunca apontar para “Contrato-Projetos” sem autorização explícita do usuário depois dos testes aprovados.
