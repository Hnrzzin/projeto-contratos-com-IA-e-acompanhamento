-- T-027 / migração 2: regras de acesso no banco (RLS), visão filtrada do funcionário e trava de colunas.
-- Reversão: reverter/20261216000002_reverter.sql

-- ---------- funções auxiliares (schema privado, fora da API) ----------
create or replace function privado.eh_adm() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.papel = 'adm' and p.ativo
  )
$$;

-- Devolve o id do funcionário ativo logado, ou null.
create or replace function privado.funcionario_atual() returns uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.funcionarios f
  join public.profiles p on p.id = f.perfil_id
  where f.perfil_id = (select auth.uid()) and f.ativo and p.ativo and p.papel = 'funcionario'
$$;

revoke all on function privado.eh_adm() from public, anon;
revoke all on function privado.funcionario_atual() from public, anon;
grant usage on schema privado to authenticated;
grant execute on function privado.eh_adm() to authenticated;
grant execute on function privado.funcionario_atual() to authenticated;

-- ---------- privilégios: anônimo não tem nada ----------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;

-- ---------- RLS ligada em tudo ----------
alter table public.profiles enable row level security;
alter table public.setores enable row level security;
alter table public.funcionarios enable row level security;
alter table public.empresas enable row level security;
alter table public.contratos enable row level security;
alter table public.valores_contrato enable row level security;
alter table public.modulos enable row level security;
alter table public.etapas enable row level security;
alter table public.atribuicoes enable row level security;
alter table public.documentos enable row level security;
alter table public.documento_versoes enable row level security;
alter table public.links_empresa enable row level security;
alter table public.registro_acessos enable row level security;

-- ---------- ADM: acesso total, exceto o registro de acessos (somente leitura) ----------
create policy adm_total on public.profiles for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.setores for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.funcionarios for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.empresas for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.contratos for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.valores_contrato for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.modulos for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.etapas for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.atribuicoes for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.documentos for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.documento_versoes for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_total on public.links_empresa for all to authenticated using (privado.eh_adm()) with check (privado.eh_adm());
create policy adm_le on public.registro_acessos for select to authenticated using (privado.eh_adm());
-- Escrita no registro de acessos: só o backend (chave de serviço, que ignora RLS).

-- ---------- Funcionário: só o que é dele ----------
create policy proprio_perfil on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy proprio_cadastro on public.funcionarios for select to authenticated
  using (perfil_id = (select auth.uid()) and ativo);
create policy proprias_atribuicoes on public.atribuicoes for select to authenticated
  using (funcionario_id = privado.funcionario_atual());
-- Etapas: somente as atribuídas ao próprio funcionário (D-58/D-65); não vê etapas de colegas.
create policy etapas_atribuidas_le on public.etapas for select to authenticated
  using (exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));
create policy etapas_atribuidas_conclui on public.etapas for update to authenticated
  using (exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()))
  with check (exists (select 1 from public.atribuicoes a where a.etapa_id = etapas.id and a.funcionario_id = privado.funcionario_atual()));
-- Módulos: só os que contêm alguma etapa atribuída (a subconsulta já passa pela RLS de etapas).
create policy modulos_com_etapa_atribuida on public.modulos for select to authenticated
  using (exists (select 1 from public.etapas e where e.modulo_id = modulos.id));
-- Sem política de funcionário em: setores, empresas, contratos, valores_contrato, documentos,
-- documento_versoes, links_empresa, registro_acessos => RLS nega tudo.

-- Funcionário só pode concluir: nenhum outro campo da etapa muda (D-58). Chave de serviço e ADM passam.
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
  return new;
end
$$;
create trigger etapas_restringe_update before update on public.etapas
  for each row execute function privado.restringe_update_etapa();

-- ---------- Visão filtrada de contratos para o funcionário (D-67) ----------
-- Campos permitidos: id, código e título. Nenhum valor nem dado do contrato além disso.
-- A visão roda com o dono (ignora a RLS de `contratos`) e filtra pelo próprio funcionário.
create view public.contratos_funcionario with (security_invoker = false) as
  select c.id, c.codigo, c.titulo
  from public.contratos c
  where c.ativo and exists (
    select 1
    from public.modulos m
    join public.etapas e on e.modulo_id = m.id
    join public.atribuicoes a on a.etapa_id = e.id
    where m.contrato_id = c.id and a.funcionario_id = privado.funcionario_atual()
  );
revoke all on public.contratos_funcionario from public, anon;
grant select on public.contratos_funcionario to authenticated;
