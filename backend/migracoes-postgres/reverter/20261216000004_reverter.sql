-- Reverte a migração 4. Perde apenas a ligação com o código da elaboração.
alter table public.contratos drop column if exists origem_codigo;
