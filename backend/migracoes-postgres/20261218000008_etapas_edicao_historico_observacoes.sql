-- Migração 8 (aprovada em 18/12/2026): editar, adicionar e arquivar etapa pontual, histórico e observações da gestora.
-- Só "Contrato-Testes" por enquanto. Reversão: reverter/20261218000008_reverter.sql

-- "Excluir" é arquivar: a etapa some das listas, mas fica no banco.
alter table public.etapas add column arquivada_em timestamptz;

-- etapa_id sem chave estrangeira de propósito: o registro sobrevive à remoção de uma série recorrente.
create table public.etapa_historico (
  id bigint generated always as identity primary key,
  etapa_id uuid not null,
  quando timestamptz not null default now(),
  autor_id uuid not null,
  autor_nome text not null,
  acao text not null check (acao in ('criacao', 'edicao', 'arquivamento', 'recuperacao')),
  campo text,
  valor_anterior text,
  valor_novo text,
  motivo text check (motivo is null or char_length(motivo) <= 300)
);
create index etapa_historico_etapa_idx on public.etapa_historico (etapa_id);

create table public.etapa_observacoes (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null,
  autor_id uuid not null,
  autor_nome text not null,
  texto text not null check (char_length(btrim(texto)) between 1 and 1000),
  criada_em timestamptz not null default now()
);
create index etapa_observacoes_etapa_idx on public.etapa_observacoes (etapa_id);

-- Só o ADM lê; ninguém edita nem apaga (nem a chave de serviço). Funcionário e anônimo não têm política nem privilégio útil.
alter table public.etapa_historico enable row level security;
alter table public.etapa_observacoes enable row level security;
revoke all on public.etapa_historico, public.etapa_observacoes from anon, authenticated, service_role;
grant select on public.etapa_historico to authenticated;
grant select, insert on public.etapa_observacoes to authenticated;
grant select, insert on public.etapa_historico, public.etapa_observacoes to service_role;
create policy adm_le on public.etapa_historico for select to authenticated using (privado.eh_adm());
create policy adm_le on public.etapa_observacoes for select to authenticated using (privado.eh_adm());
create policy adm_acrescenta on public.etapa_observacoes for insert to authenticated with check (privado.eh_adm());

-- ---------- funcionário não vê nem conclui etapa arquivada ----------
alter policy etapas_atribuidas_le on public.etapas
  using (arquivada_em is null and exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));
alter policy etapas_atribuidas_conclui on public.etapas
  using (arquivada_em is null and exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));

create or replace view public.contratos_funcionario with (security_invoker = false) as
  select c.id, c.codigo
  from public.contratos c
  where c.ativo and exists (
    select 1
    from public.modulos m
    join public.etapas e on e.modulo_id = m.id
    join public.atribuicoes a on a.etapa_id = e.id
    where m.contrato_id = c.id and e.arquivada_em is null and a.funcionario_id = privado.funcionario_atual()
  );
create or replace view public.modulos_funcionario with (security_invoker = false) as
  select m.id, m.contrato_id, m.numero, m.nome
  from public.modulos m
  where exists (
    select 1
    from public.etapas e
    join public.atribuicoes a on a.etapa_id = e.id
    where e.modulo_id = m.id and e.arquivada_em is null and a.funcionario_id = privado.funcionario_atual()
  );

create or replace function privado.restringe_update_etapa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' or privado.eh_adm() then
    return new;
  end if;
  if (new.id, new.modulo_id, new.numero, new.nome, new.prazo, new.criterio_aceite, new.tipo, new.recorrencia, new.serie_id,
      new.responsavel_nome, new.concluida_em_nome_de, new.arquivada_em)
     is distinct from (old.id, old.modulo_id, old.numero, old.nome, old.prazo, old.criterio_aceite, old.tipo, old.recorrencia, old.serie_id,
      old.responsavel_nome, old.concluida_em_nome_de, old.arquivada_em) then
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

-- ---------- alterações com histórico: cada função é uma transação, então alteração e registro valem juntos ----------
-- Erros de regra saem como exceção P0001 com um código curto na mensagem; o backend traduz.

-- Devolve a etapa travada para alteração; recusa etapa inexistente ou de contrato arquivado.
create function privado.etapa_para_alterar(p_etapa uuid) returns public.etapas
language plpgsql set search_path = '' as $$
declare e public.etapas;
begin
  select et.* into e from public.etapas et
    join public.modulos m on m.id = et.modulo_id
    join public.contratos c on c.id = m.contrato_id and c.ativo
    where et.id = p_etapa for update of et;
  if not found then raise exception 'etapa_inexistente'; end if;
  return e;
end
$$;

-- Atribui (ou remove) o responsável; em etapa recorrente vale para a série inteira.
create function public.atribuir_etapa(p_etapa uuid, p_funcionario uuid, p_autor uuid, p_autor_nome text, p_motivo text default null) returns void
language plpgsql set search_path = '' as $$
declare e public.etapas; alvo record; nome_novo text; nome_antigo text;
begin
  e := privado.etapa_para_alterar(p_etapa);
  if e.arquivada_em is not null then raise exception 'arquivada'; end if;
  if e.recorrencia = 'nenhuma' and e.concluida then raise exception 'concluida'; end if;
  if p_funcionario is not null then
    select f.nome into nome_novo from public.funcionarios f where f.id = p_funcionario and f.ativo;
    if not found then raise exception 'funcionario_invalido'; end if;
  end if;
  for alvo in
    select et.id, et.responsavel_nome from public.etapas et
    where et.id = e.id or (e.serie_id is not null and et.serie_id = e.serie_id and et.arquivada_em is null)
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

-- Edita etapa pontual em aberto. Campo nulo = não mexer; o responsável só muda se p_mudar_responsavel.
create function public.editar_etapa(p_etapa uuid, p_nome text, p_prazo date, p_tipo text, p_mudar_responsavel boolean, p_funcionario uuid, p_motivo text, p_autor uuid, p_autor_nome text) returns void
language plpgsql set search_path = '' as $$
declare e public.etapas;
begin
  e := privado.etapa_para_alterar(p_etapa);
  if e.arquivada_em is not null then raise exception 'arquivada'; end if;
  if e.recorrencia <> 'nenhuma' then raise exception 'recorrente'; end if;
  if e.concluida then raise exception 'concluida'; end if;
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, campo, valor_anterior, valor_novo, motivo)
    select e.id, p_autor, p_autor_nome, 'edicao', v.campo, v.antes, v.depois, p_motivo
    from (values ('nome', e.nome, p_nome), ('prazo', e.prazo::text, p_prazo::text), ('tipo', e.tipo, p_tipo)) as v (campo, antes, depois)
    where v.depois is not null and v.depois is distinct from v.antes;
  update public.etapas set nome = coalesce(p_nome, nome), prazo = coalesce(p_prazo, prazo), tipo = coalesce(p_tipo, tipo) where id = e.id;
  if p_mudar_responsavel then
    perform public.atribuir_etapa(p_etapa, p_funcionario, p_autor, p_autor_nome, p_motivo);
  end if;
end
$$;

-- Acrescenta etapa pontual no módulo informado ou em "Etapas do contrato" (criado se faltar).
create function public.criar_etapa(p_contrato uuid, p_modulo uuid, p_nome text, p_prazo date, p_tipo text, p_funcionario uuid, p_motivo text, p_autor uuid, p_autor_nome text) returns uuid
language plpgsql set search_path = '' as $$
declare modulo uuid; nova uuid; liberado timestamptz;
begin
  -- Trava o contrato: numeração e checagem de duplicidade não correm em paralelo (clique duplo).
  select c.assinaturas_confirmadas_em into liberado from public.contratos c where c.id = p_contrato and c.ativo for update;
  if not found then raise exception 'contrato_inexistente'; end if;
  if liberado is null then raise exception 'sem_assinaturas'; end if;
  if p_modulo is not null then
    select m.id into modulo from public.modulos m where m.id = p_modulo and m.contrato_id = p_contrato;
    if not found then raise exception 'modulo_invalido'; end if;
  else
    select m.id into modulo from public.modulos m where m.contrato_id = p_contrato and m.nome = 'Etapas do contrato' order by m.numero limit 1;
    if not found then
      insert into public.modulos (contrato_id, numero, nome, descricao)
        select p_contrato, coalesce(max(m.numero), 0) + 1, 'Etapas do contrato', 'Etapas acrescentadas pela administradora.'
        from public.modulos m where m.contrato_id = p_contrato
        returning id into modulo;
    end if;
  end if;
  if exists (select 1 from public.etapas e where e.modulo_id = modulo and lower(e.nome) = lower(p_nome) and e.prazo = p_prazo and e.arquivada_em is null) then
    raise exception 'duplicada';
  end if;
  insert into public.etapas (modulo_id, numero, nome, prazo, tipo)
    select modulo, coalesce(max(e.numero), 0) + 1, p_nome, p_prazo, p_tipo from public.etapas e where e.modulo_id = modulo
    returning id into nova;
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, campo, valor_novo, motivo)
    values (nova, p_autor, p_autor_nome, 'criacao', 'etapa', p_nome || ' · ' || p_prazo || ' · ' || p_tipo, p_motivo);
  if p_funcionario is not null then
    perform public.atribuir_etapa(nova, p_funcionario, p_autor, p_autor_nome, p_motivo);
  end if;
  return nova;
end
$$;

-- Arquiva (p_arquivar) ou recupera uma etapa pontual. Nunca apaga.
create function public.arquivar_etapa(p_etapa uuid, p_arquivar boolean, p_motivo text, p_autor uuid, p_autor_nome text) returns void
language plpgsql set search_path = '' as $$
declare e public.etapas;
begin
  e := privado.etapa_para_alterar(p_etapa);
  if e.recorrencia <> 'nenhuma' then raise exception 'recorrente'; end if;
  if (e.arquivada_em is not null) = p_arquivar then raise exception 'sem_mudanca'; end if;
  update public.etapas set arquivada_em = case when p_arquivar then now() end where id = e.id;
  insert into public.etapa_historico (etapa_id, autor_id, autor_nome, acao, motivo)
    values (e.id, p_autor, p_autor_nome, case when p_arquivar then 'arquivamento' else 'recuperacao' end, p_motivo);
end
$$;

-- Observação da gestora: só acrescenta. Recusa o mesmo texto repetido em menos de um minuto.
create function public.observar_etapa(p_etapa uuid, p_texto text, p_autor uuid, p_autor_nome text) returns void
language plpgsql set search_path = '' as $$
declare e public.etapas;
begin
  e := privado.etapa_para_alterar(p_etapa);
  if e.arquivada_em is not null then raise exception 'arquivada'; end if;
  if exists (select 1 from public.etapa_observacoes o where o.etapa_id = e.id and o.autor_id = p_autor and o.texto = p_texto and o.criada_em > now() - interval '1 minute') then
    raise exception 'duplicada';
  end if;
  insert into public.etapa_observacoes (etapa_id, autor_id, autor_nome, texto) values (e.id, p_autor, p_autor_nome, p_texto);
end
$$;

-- As funções só podem ser chamadas pelo backend (chave de serviço).
revoke all on function privado.etapa_para_alterar(uuid) from public, anon, authenticated;
grant execute on function privado.etapa_para_alterar(uuid) to service_role;
revoke all on function public.atribuir_etapa(uuid, uuid, uuid, text, text),
  public.editar_etapa(uuid, text, date, text, boolean, uuid, text, uuid, text),
  public.criar_etapa(uuid, uuid, text, date, text, uuid, text, uuid, text),
  public.arquivar_etapa(uuid, boolean, text, uuid, text),
  public.observar_etapa(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.atribuir_etapa(uuid, uuid, uuid, text, text),
  public.editar_etapa(uuid, text, date, text, boolean, uuid, text, uuid, text),
  public.criar_etapa(uuid, uuid, text, date, text, uuid, text, uuid, text),
  public.arquivar_etapa(uuid, boolean, text, uuid, text),
  public.observar_etapa(uuid, text, uuid, text) to service_role;
