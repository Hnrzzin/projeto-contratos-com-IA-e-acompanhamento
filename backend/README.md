# backend

Backend Node + TypeScript + Fastify: contratos e elaboração (SQLite), login, cadastros, link da empresa, envio para assinatura, importação e acompanhamento (Supabase), IA e PDF. Só escuta em `127.0.0.1`.

## Variáveis de ambiente (sem valores; ver `.env.example`)

O backend lê o ambiente do processo; não carrega `.env`.

| Variável | Uso |
|---|---|
| `PORTA` | porta HTTP (padrão 3000) |
| `CAMINHO_BANCO` | arquivo SQLite; padrão `backend/dados/contratos.db` |
| `URL_SERVICO_IA` | servico-ia; padrão `http://127.0.0.1:8000` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | login e dados no Supabase. Sem as três o backend **não inicia** |
| `PERMITIR_SEM_LOGIN` | `1` permite iniciar sem Supabase (rotas abertas; só local, sem dados reais) |
| `ORIGENS_PERMITIDAS` | origens extras aceitas em pedidos que alteram dados (vírgula); localhost já é aceito |
| `PROXY_CONFIAVEL` | proxy cujo `X-Forwarded-For` é aceito (padrão: o próprio computador) |
| `IA_PROVEDOR` | `simulada` (padrão), `openrouter` ou `anthropic`; valor desconhecido ou sem chave impede o início |
| `IA_DOCUMENTOS` | `1` permite enviar PDF e texto de anexo ao provedor de IA, sempre com confirmação na tela. Desligado por padrão |
| `CHAVE_OPENROUTER`, `MODELOS_OPENROUTER`, `LIMITE_DIARIO_OPENROUTER` | OpenRouter |
| `IA_ANTHROPIC`, `CHAVE_ANTHROPIC`, `MODELO_ANTHROPIC` | Anthropic |

A mensagem digitada na elaboração e o texto das cláusulas vão ao provedor de IA real quando ele está ligado, mesmo sem `IA_DOCUMENTOS`.

## Banco SQLite local

Na etapa 1 da D-51, o banco local usa o driver embutido `node:sqlite`. Sem `CAMINHO_BANCO`, o arquivo padrão é `backend/dados/contratos.db`, relativo à raiz do repositório. Para usar outro local, defina `CAMINHO_BANCO` no ambiente do processo antes de iniciar o backend.

Para zerar o banco local, pare o backend e apague o arquivo configurado em `CAMINHO_BANCO` — ou `backend/dados/contratos.db` quando a variável não estiver definida. Na próxima inicialização, as migrações serão reaplicadas e os dados fictícios iniciais serão carregados.

## Scripts

```powershell
npm install      # usa o package-lock.json
npm run build    # compila para dist/
npm start        # node dist/index.js
```

Resposta de `GET /health`: `{"status":"ok","servico":"backend","servicoIa":{...},"ia":"simulada|openrouter|anthropic","iaDocumentos":false}`.

## Testes

`npm test` compila e roda `node --test`. Usa serviços falsos: não comprova o comportamento num Postgres real (RLS, índices e funções).
