-- Texto dos anexos que o usuário confirmou enviar à IA: sem ele, o conteúdo se perdia depois da mensagem em que foi anexado.
-- Fica fora de `mensagens` para não voltar ao navegador. Reversão (manual): DROP TABLE anexos_texto;
CREATE TABLE anexos_texto (
  contrato_codigo TEXT NOT NULL REFERENCES contratos (codigo),
  arquivo TEXT NOT NULL,
  texto TEXT NOT NULL,
  PRIMARY KEY (contrato_codigo, arquivo)
);
