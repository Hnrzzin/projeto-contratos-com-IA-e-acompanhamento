-- T-031, achado A-28: a chave de serviço (service_role) não conseguia atualizar `etapas`.
-- O gatilho restringe_update_etapa fica no schema `privado` e chama privado.eh_adm(); só `authenticated` tinha acesso a
-- ambos, e o resultado era "permission denied for schema privado" (depois, "for function eh_adm").
-- O gatilho já deixa passar quem não é `authenticated` (migração 2). Correção mínima:
--   1) USAGE no schema; 2) EXECUTE só em eh_adm() (sem auth.uid() ela devolve falso). Nada de tabelas; `anon` segue sem nada.
grant usage on schema privado to service_role;
grant execute on function privado.eh_adm() to service_role;
