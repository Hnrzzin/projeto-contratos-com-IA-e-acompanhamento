-- Perfis da Novale (outros CNPJs do grupo) e dados da contratada. Aprovado pelo usuário em 17/12/2026. Só "Contrato-Testes".
-- Reversão: reverter/20261217000007_reverter.sql
alter table public.empresas
  add column endereco text check (endereco is null or char_length(endereco) <= 300),
  add column representante text check (representante is null or char_length(representante) <= 200);
