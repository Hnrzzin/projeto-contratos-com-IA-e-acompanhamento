-- Migração 9 (18/12/2026): trocar o responsável de uma série não mexe nas repetições concluídas.
-- Só "Contrato-Testes" por enquanto. Reversão: reverter/20261218000009_reverter.sql

-- Atribui (ou remove) o responsável; em etapa recorrente vale para as repetições em aberto. Concluída nunca muda.
create or replace function public.atribuir_etapa(p_etapa uuid, p_funcionario uuid, p_autor uuid, p_autor_nome text, p_motivo text default null) returns void
language plpgsql set search_path = '' as $$
declare e public.etapas; alvo record; nome_novo text; nome_antigo text;
begin
  e := privado.etapa_para_alterar(p_etapa);
  if e.arquivada_em is not null then raise exception 'arquivada'; end if;
  if e.recorrencia = 'nenhuma' and e.concluida then raise exception 'concluida'; end if;
  if e.recorrencia <> 'nenhuma' and not exists (select 1 from public.etapas et where (et.id = e.id or et.serie_id = e.serie_id) and et.arquivada_em is null and not et.concluida) then
    raise exception 'concluida';
  end if;
  if p_funcionario is not null then
    select f.nome into nome_novo from public.funcionarios f where f.id = p_funcionario and f.ativo;
    if not found then raise exception 'funcionario_invalido'; end if;
  end if;
  for alvo in
    select et.id, et.responsavel_nome from public.etapas et
    where (et.id = e.id or (e.serie_id is not null and et.serie_id = e.serie_id and et.arquivada_em is null))
      and not et.concluida
    for update
  loop
    if (p_funcionario is null and not exists (select 1 from public.atribuicoes a where a.etapa_id = alvo.id))
       or (p_funcionario is not null and exists (select 1 from public.atribuicoes a where a.etapa_id = alvo.id and a.funcionario_id = p_funcionario)) then
      continue;
    end if;
    select f.nome into nome_antigo from public.atribuicoes a join public.funcionarios f on f.id = a.funcionario_id where a.etapa_id = alvo.id limit 1;
    delete from public.atribuicoes where etapa_id = alvo.id;
    if p_funcionario is not null then
      insert into public.atribuicoes (etapa_id, funcionario_id) values (alvo.id, p_funcionario);
    end if;
    insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, campo, valor_anterior, valor_novo, motivo)
      values (alvo.id, p_autor, p_autor_nome, 'edicao', 'responsavel', coalesce(nome_antigo, alvo.responsavel_nome), coalesce(nome_novo, alvo.responsavel_nome), p_motivo);
  end loop;
end
$$;
