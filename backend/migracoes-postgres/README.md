# Migrações Postgres (T-027, D-74)

Somente Postgres/Supabase (usam `auth.users`, RLS e funções do Supabase). Separadas de `../migracoes/` (SQLite, usado nos testes locais).

## Ordem
1. `20261216000001_tabelas_base.sql`
2. `20261216000002_politicas_acesso.sql`
3. `20261216000003_corrige_gatilho_etapas_servico.sql` (A-28: USAGE no schema `privado` e EXECUTE em `eh_adm()` para a chave de serviço; criada na T-031, **aplicada só em Contrato-Testes; produção aguarda autorização**)
4. `20261216000004_origem_codigo_contrato.sql` (campo `origem_codigo` para o espelho do contrato; **só Contrato-Testes; produção aguarda autorização**)
5. `20261216000005_acompanhamento_delegacao.sql` (tipo/repetição das etapas, cobranças, confirmação das assinaturas; **só Contrato-Testes; produção aguarda autorização**)
6. `20261217000007_dados_empresa_novale.sql` (endereço e representante em `empresas`, para os perfis da Novale; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261217000007_reverter.sql`)
7. `20261218000008_etapas_edicao_historico_observacoes.sql` (arquivar etapa, histórico e observações; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261218000008_reverter.sql`, que apaga histórico e observações)
8. `20261218000009_serie_concluida_mantem_responsavel.sql` (só a função `atribuir_etapa`; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261218000009_reverter.sql`)
9. `20261218000010_arquivamento_autoria.sql` (quem arquivou e quando; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261218000010_reverter.sql`)
10. `20261218000011_transacoes_e_unicidade.sql` (um documento por tipo, um link ativo por contrato e funções transacionais de acompanhamento; **só Contrato-Testes; produção aguarda autorização**; rodar antes `testes/duplicidades.sql`, só leitura; reversão em `reverter/20261218000011_reverter.sql`, sem perda de dados)

11. `20261221000012_observacao_do_funcionario.sql` (tabela `etapa_observacao_funcionario`, T-078: observação única do funcionário, sem leitura por tela; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261221000012_reverter.sql`, que apaga as observações)

12. `20261221000013_excluir_etapa_concluida.sql` (função `excluir_etapa_concluida`, C1/T-077: apaga a etapa concluída com histórico e observações numa transação; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261221000013_reverter.sql`; teste em `testes/exclusao-concluida.sql`)

13. `20261221000014_concluir_etapa_com_observacao.sql` (função `concluir_etapa` e política de INSERT do funcionário, C2/T-078: conclusão e observação numa transação, com a sessão do funcionário; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261221000014_reverter.sql`; teste em `testes/concluir-com-observacao.sql`)

14. `20261221000015_observacao_do_adm.sql` (coluna `modulos.aceite_observacao` e função `concluir_etapa_pelo_adm`, melhoria 2: observação opcional do ADM; **só Contrato-Testes; produção aguarda autorização**; reversão em `reverter/20261221000015_reverter.sql`; teste em `testes/observacao-do-adm.sql`)

Testes SQL (só no projeto de testes): `testes/isolamento.sql` (termina em ROLLBACK; exige tabelas vazias) e `testes/isolamento-etapas.sql` (migrações 8 e 9; termina em ROLLBACK; banco populado).

## Reversão
Na ordem inversa: 11, 10, 9, 8 e 7 (arquivos em `reverter/`), depois `reverter/20261216000005_reverter.sql`, `reverter/20261216000004_reverter.sql`, `reverter/20261216000003_reverter.sql`, `reverter/20261216000002_reverter.sql` (retira acesso, mantém dados) e depois `reverter/20261216000001_reverter.sql` (apaga tabelas; só no projeto de testes). Em produção, reverter = nova migração corretiva.

## Como executar (só em “Contrato-Testes”)
- **Conector Supabase da sessão do Claude:** `apply_migration` com o conteúdo de cada arquivo e `execute_sql` com o teste, informando o `project_id` do projeto de testes. Não usa chave nem senha.
- **Cliente SQL com conexão direta** (psql ou equivalente): variável `URL_POSTGRES_TESTES` (nome proposto; valor só no ambiente do processo, nunca em arquivo versionado).

Nunca apontar para “Contrato-Projetos” sem autorização explícita do usuário depois dos testes aprovados.
