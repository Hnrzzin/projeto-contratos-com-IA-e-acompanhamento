-- T-078 (D-113): uma única observação do funcionário, gravada ao concluir a etapa.
-- Tabela PRÓPRIA, separada de `etapa_observacoes` (que é do ADM e aparece na tela dele): S-02 não aprovada, então
-- esta observação fica gravada e sem leitura por tela alguma. Só o backend (chave de serviço) insere e lê.
create table public.etapa_observacao_funcionario (
  etapa_id uuid primary key references public.etapas (id) on delete cascade, -- uma por etapa
  funcionario_id uuid not null references public.funcionarios (id),
  texto text not null check (char_length(btrim(texto)) between 1 and 1000),
  criada_em timestamptz not null default now()
);

-- Sem política: nenhum usuário logado lê ou escreve. Ninguém edita nem apaga (nem a chave de serviço); a exclusão
-- de uma etapa concluída (T-077) leva a observação junto, pelo ON DELETE CASCADE.
alter table public.etapa_observacao_funcionario enable row level security;
revoke all on public.etapa_observacao_funcionario from anon, authenticated, service_role;
grant select, insert on public.etapa_observacao_funcionario to service_role;
