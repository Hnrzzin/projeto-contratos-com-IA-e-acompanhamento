-- Reverte a migração 3. Volta ao comportamento anterior (chave de serviço sem acesso a `etapas`).
revoke execute on function privado.eh_adm() from service_role;
revoke usage on schema privado from service_role;
