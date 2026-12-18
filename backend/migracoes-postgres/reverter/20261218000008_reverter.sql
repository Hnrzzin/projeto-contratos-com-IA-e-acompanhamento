-- Reverte a migração 8. APAGA histórico e observações, e etapas arquivadas voltam a aparecer.
drop function public.observar_etapa(uuid, text, uuid, text);
drop function public.arquivar_etapa(uuid, boolean, text, uuid, text);
drop function public.criar_etapa(uuid, uuid, text, date, text, uuid, text, uuid, text);
drop function public.editar_etapa(uuid, text, date, text, boolean, uuid, text, uuid, text);
drop function public.atribuir_etapa(uuid, uuid, uuid, text, text);
drop function privado.etapa_para_alterar(uuid);
drop table public.etapa_observacoes;
drop table public.etapa_historico;

alter policy etapas_atribuidas_le on public.etapas
  using (exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));
alter policy etapas_atribuidas_conclui on public.etapas
  using (exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));
create or replace view public.contratos_funcionario with (security_invoker = false) as
  select c.id, c.codigo from public.contratos c
  where c.ativo and exists (
    select 1 from public.modulos m join public.etapas e on e.modulo_id = m.id join public.atribuicoes a on a.etapa_id = e.id
    where m.contrato_id = c.id and a.funcionario_id = privado.funcionario_atual());
create or replace view public.modulos_funcionario with (security_invoker = false) as
  select m.id, m.contrato_id, m.numero, m.nome from public.modulos m
  where exists (
    select 1 from public.etapas e join public.atribuicoes a on a.etapa_id = e.id
    where e.modulo_id = m.id and a.funcionario_id = privado.funcionario_atual());

create or replace function privado.restringe_update_etapa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or privado.eh_adm() then
    return new;
  end if;
  if (new.id, new.modulo_id, new.numero, new.nome, new.prazo, new.criterio_aceite, new.tipo, new.recorrencia, new.serie_id,
      new.responsavel_nome, new.concluida_em_nome_de)
     is distinct from (old.id, old.modulo_id, old.numero, old.nome, old.prazo, old.criterio_aceite, old.tipo, old.recorrencia, old.serie_id,
      old.responsavel_nome, old.concluida_em_nome_de) then
    raise exception 'funcionário só pode concluir etapas' using errcode = '42501';
  end if;
  if new.concluida_por is distinct from old.concluida_por and not (old.concluida = false and new.concluida = true) then
    raise exception 'funcionário não altera quem concluiu' using errcode = '42501';
  end if;
  if new.concluida is distinct from old.concluida or new.concluida_em is distinct from old.concluida_em then
    if old.concluida = false and new.concluida = true then
      new.concluida_em := now();
      new.concluida_por := 'funcionario';
    else
      raise exception 'funcionário só pode concluir uma etapa pendente; não reabre nem altera a data' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
alter table public.etapas drop column arquivada_em;
