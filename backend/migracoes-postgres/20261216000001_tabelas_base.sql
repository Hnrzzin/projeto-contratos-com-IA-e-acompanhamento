-- T-027 / migração 1: tabelas base do plano D-74 (Postgres/Supabase).
-- Só Postgres (usa auth.users do Supabase). Não editar depois de aplicada: correção = nova migração.
-- Reversão: reverter/20261216000001_reverter.sql

create schema if not exists privado;

-- Perfis com login. Um por usuário do Supabase Auth.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  papel text not null check (papel in ('adm', 'funcionario')),
  email text not null unique,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
-- D-53: o ADM é uma única pessoa.
create unique index profiles_um_adm on public.profiles (papel) where papel = 'adm';

create table public.setores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- Funcionário é cadastrado pelo ADM antes do primeiro login; perfil_id liga ao login quando existir.
create table public.funcionarios (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid unique references public.profiles (id),
  setor_id uuid references public.setores (id),
  nome text not null,
  email text not null unique,
  cargo text,
  ativo boolean not null default true, -- D-11: remover = desativar
  criado_em timestamptz not null default now()
);

-- Empresas contratantes e empresas Novale (D-59).
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('contratante', 'novale')),
  nome text not null,
  cnpj text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create sequence public.contratos_numero_seq;

create table public.contratos (
  id uuid primary key default gen_random_uuid(),
  numero integer not null unique default nextval('public.contratos_numero_seq'),
  codigo text generated always as ('CTR-' || lpad(numero::text, 3, '0')) stored unique,
  titulo text not null,
  empresa_id uuid not null references public.empresas (id),
  empresa_novale_id uuid references public.empresas (id),
  fase text not null default 'elaboracao' check (fase in ('elaboracao', 'formalizacao', 'operacao')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Valores ficam em tabela própria (D-63/D-67): nada de valor em `contratos`.
create table public.valores_contrato (
  contrato_id uuid primary key references public.contratos (id) on delete cascade,
  valor_total numeric(14, 2) not null check (valor_total >= 0),
  moeda text not null default 'BRL',
  condicoes_pagamento text
);

create table public.modulos (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos (id) on delete cascade,
  numero integer not null,
  nome text not null,
  descricao text,
  aceite_em timestamptz, -- D-72: aceite registrado manualmente pelo ADM
  unique (contrato_id, numero)
);

create table public.etapas (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid not null references public.modulos (id) on delete cascade,
  numero integer not null,
  nome text not null,
  prazo date,
  criterio_aceite text,
  concluida boolean not null default false,
  concluida_em timestamptz,
  unique (modulo_id, numero),
  check (concluida = (concluida_em is not null))
);

create table public.atribuicoes (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null references public.etapas (id) on delete cascade,
  funcionario_id uuid not null references public.funcionarios (id),
  criado_em timestamptz not null default now(),
  unique (etapa_id, funcionario_id)
);

create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos (id) on delete cascade,
  tipo text not null check (tipo in ('minuta', 'contrato_pdf', 'assinado', 'anexo')),
  nome text not null,
  criado_em timestamptz not null default now()
);

create table public.documento_versoes (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references public.documentos (id) on delete cascade,
  versao integer not null,
  caminho_storage text not null, -- caminho no bucket privado; nunca o arquivo aqui
  hash_sha256 text,
  criado_em timestamptz not null default now(),
  unique (documento_id, versao)
);

-- D-54/D-74: só o hash (SHA-256 em hexadecimal, 64 caracteres) do token; o token nunca é guardado.
create table public.links_empresa (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id),
  token_hash text not null unique check (char_length(token_hash) = 64),
  expira_em timestamptz not null,
  revogado_em timestamptz,
  desativado_em timestamptz, -- preenchido quando o assinado é recebido
  criado_em timestamptz not null default now()
);

create table public.registro_acessos (
  id uuid primary key default gen_random_uuid(),
  link_id uuid references public.links_empresa (id),
  perfil_id uuid references public.profiles (id),
  evento text not null,
  ip inet,
  criado_em timestamptz not null default now()
);

create index atribuicoes_funcionario_idx on public.atribuicoes (funcionario_id);
create index etapas_modulo_idx on public.etapas (modulo_id);
create index modulos_contrato_idx on public.modulos (contrato_id);
create index registro_acessos_link_idx on public.registro_acessos (link_id);
