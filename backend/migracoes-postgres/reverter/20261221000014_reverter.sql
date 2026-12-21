-- Reverte a migração 14. Dados não são apagados; a conclusão volta ao PATCH com a sessão do funcionário e a observação à chave de serviço.
drop function if exists public.concluir_etapa(uuid, text);
drop policy if exists funcionario_grava_ao_concluir on public.etapa_observacao_funcionario;
revoke insert on public.etapa_observacao_funcionario from authenticated;
