-- Reverte a migração 5 (restaura o gatilho da migração 2). Perde tipo/repetição das etapas, cobranças e a confirmação.
drop table if exists public.cobrancas;
alter table public.etapas drop column if exists serie_id, drop column if exists recorrencia, drop column if exists tipo;
alter table public.contratos drop column if exists assinaturas_confirmadas_em;
create or replace function privado.restringe_update_etapa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or privado.eh_adm() then
    return new;
  end if;
  if (new.id, new.modulo_id, new.numero, new.nome, new.prazo, new.criterio_aceite)
     is distinct from (old.id, old.modulo_id, old.numero, old.nome, old.prazo, old.criterio_aceite) then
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
