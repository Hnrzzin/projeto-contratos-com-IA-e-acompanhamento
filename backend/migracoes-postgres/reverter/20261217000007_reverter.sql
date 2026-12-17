-- Reverte a migração 7. Perde endereço e representante já cadastrados.
alter table public.empresas drop column if exists endereco, drop column if exists representante;
