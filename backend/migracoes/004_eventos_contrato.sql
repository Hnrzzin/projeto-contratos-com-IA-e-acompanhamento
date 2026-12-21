-- Trilha de eventos da elaboração (Fase 3, parte 6): quem fez o quê e quando em cada contrato. Só acrescenta; nada se altera nem se apaga.
-- Reversão (manual, só se necessário): DROP TRIGGER eventos_contrato_sem_alterar; DROP TRIGGER eventos_contrato_sem_apagar; DROP TABLE eventos_contrato;
CREATE TABLE eventos_contrato (
  id INTEGER PRIMARY KEY,
  contrato_codigo TEXT NOT NULL REFERENCES contratos (codigo),
  quando TEXT NOT NULL,
  autor TEXT NOT NULL,
  acao TEXT NOT NULL,
  detalhe TEXT
);
CREATE INDEX eventos_contrato_idx ON eventos_contrato (contrato_codigo, id);
CREATE TRIGGER eventos_contrato_sem_alterar BEFORE UPDATE ON eventos_contrato BEGIN SELECT RAISE(ABORT, 'eventos_contrato só aceita inclusão'); END;
CREATE TRIGGER eventos_contrato_sem_apagar BEFORE DELETE ON eventos_contrato BEGIN SELECT RAISE(ABORT, 'eventos_contrato só aceita inclusão'); END;
