-- Envio e assinatura nos detalhes do contrato (plano aprovado em 16/12/2026).
-- Liga o contrato espelhado no Supabase ao código usado na elaboração (SQLite), de forma única.
-- Sem dados novos e sem mudança de política: a RLS existente de `contratos` continua valendo para o novo campo.
alter table public.contratos add column origem_codigo text unique;
