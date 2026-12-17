-- Importar contrato existente (item C, aprovado em 17/12/2026). Só "Contrato-Testes" por enquanto.
-- Sem valores e sem dados bancários. Reversão: reverter/20261217000006_reverter.sql

-- Contrato já assinado, cadastrado pelo ADM: marca de origem e dados básicos digitados.
alter table public.contratos
  add column origem text not null default 'elaboracao' check (origem in ('elaboracao', 'importado')),
  add column codigo_referencia text,
  add column assinado_em date,
  add column vigencia_inicio date,
  add column vigencia_fim date;

-- Responsável informativo (só o nome, sem login) e registro de quem concluiu e em nome de quem.
alter table public.etapas
  add column responsavel_nome text check (responsavel_nome is null or char_length(responsavel_nome) between 1 and 80),
  add column concluida_por text check (concluida_por in ('funcionario', 'adm')),
  add column concluida_em_nome_de text check (concluida_em_nome_de is null or char_length(concluida_em_nome_de) between 1 and 80);

-- O funcionário continua só concluindo: os campos novos ficam protegidos e a conclusão dele é registrada.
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
