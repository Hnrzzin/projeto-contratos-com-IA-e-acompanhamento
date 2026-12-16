-- Migração 001: esquema inicial. SQL portável entre SQLite e Postgres:
-- só tipos TEXT/INTEGER, sem AUTOINCREMENT, sem recursos exclusivos de SQLite. Não editar depois de aplicada.

CREATE TABLE contratos (
  codigo TEXT NOT NULL PRIMARY KEY,
  numero INTEGER NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  empresa TEXT NOT NULL,
  responsavel TEXT NOT NULL,
  etapa TEXT NOT NULL CHECK (etapa IN ('contexto', 'revisao', 'formalizacao', 'gestao')),
  elaboracao TEXT NOT NULL CHECK (elaboracao IN ('Em andamento', 'Aguardando informações', 'Em revisão', 'Aprovada internamente', 'Arquivada')),
  assinatura TEXT CHECK (assinatura IN ('Aguardando envio', 'Enviada', 'Parcialmente assinada', 'Assinada', 'Formalizada')),
  vigencia TEXT CHECK (vigencia IN ('Vigente internamente', 'Substituída')),
  operacao TEXT CHECK (operacao IN ('Pendente', 'Em andamento', 'Concluída', 'Atrasada', 'Reaberta')),
  vigencia_ate TEXT,
  proximo_marco_titulo TEXT,
  proximo_marco_detalhe TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE clausulas (
  contrato_codigo TEXT NOT NULL REFERENCES contratos (codigo),
  ordem INTEGER NOT NULL,
  numero TEXT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('Pendente', 'Aprovada', 'Rejeitada', 'Alterada')),
  motivo TEXT,
  texto_original TEXT,
  PRIMARY KEY (contrato_codigo, numero)
);

CREATE TABLE mensagens (
  contrato_codigo TEXT NOT NULL REFERENCES contratos (codigo),
  ordem INTEGER NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('usuario', 'assistente')),
  autor TEXT NOT NULL,
  hora TEXT NOT NULL,
  texto TEXT NOT NULL,
  anexo_arquivo TEXT,
  anexo_tamanho TEXT,
  PRIMARY KEY (contrato_codigo, ordem)
);
