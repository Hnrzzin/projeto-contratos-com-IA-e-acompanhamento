-- Reverte a migração 13. Dados não são apagados; a exclusão volta ao DELETE simples em `etapas` (que deixa histórico órfão).
drop function if exists public.excluir_etapa_concluida(uuid);
