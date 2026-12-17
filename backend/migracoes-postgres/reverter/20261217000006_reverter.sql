-- Reverte a migração 6 (importar contrato existente). Perde os dados das colunas removidas.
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
alter table public.etapas drop column concluida_em_nome_de, drop column concluida_por, drop column responsavel_nome;
alter table public.contratos drop column vigencia_fim, drop column vigencia_inicio, drop column assinado_em, drop column codigo_referencia, drop column origem;
