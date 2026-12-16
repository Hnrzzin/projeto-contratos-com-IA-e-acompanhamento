-- Parte B (plano aprovado em 16/12/2026): liberação do acompanhamento, tipo e repetição das etapas, cobranças.
-- Cada repetição de uma etapa recorrente é uma linha própria de `etapas` (mesma `serie_id`), então RLS, atribuição,
-- conclusão pelo funcionário e gatilho continuam iguais.

alter table public.contratos add column assinaturas_confirmadas_em timestamptz;

alter table public.etapas
  add column tipo text not null default 'interna' check (tipo in ('interna', 'externa')),
  add column recorrencia text not null default 'nenhuma' check (recorrencia in ('nenhuma', 'mensal', 'semanal')),
  add column serie_id uuid;
create index etapas_serie_idx on public.etapas (serie_id);

-- Cobranças registradas pelo ADM em etapas externas (somente ADM).
create table public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null references public.etapas (id) on delete cascade,
  registrada_em timestamptz not null default now()
);
alter table public.cobrancas enable row level security;
create policy adm_total on public.cobrancas for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
revoke all on public.cobrancas from anon;

-- O funcionário continua só concluindo: os campos novos também ficam protegidos contra alteração por ele.
create or replace function privado.restringe_update_etapa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or privado.eh_adm() then
    return new;
  end if;
  if (new.id, new.modulo_id, new.numero, new.nome, new.prazo, new.criterio_aceite, new.tipo, new.recorrencia, new.serie_id)
     is distinct from (old.id, old.modulo_id, old.numero, old.nome, old.prazo, old.criterio_aceite, old.tipo, old.recorrencia, old.serie_id) then
    raise exception 'funcionário só pode concluir etapas' using errcode = '42501';
  end if;
  if new.concluida is distinct from old.concluida or new.concluida_em is distinct from old.concluida_em then
    if old.concluida = false and new.concluida = true then
      new.concluida_em := now();
    else
      raise exception 'funcionário só pode concluir uma etapa pendente; não reabre nem altera a data' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
