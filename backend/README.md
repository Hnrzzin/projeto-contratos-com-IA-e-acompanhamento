# backend

Backend Node + TypeScript + Fastify. Nesta task (T-003) só expõe `GET /health`, que também consulta o `/health` do servico-ia.

- Porta padrão: 3000 (variável `PORTA`).
- O endereço do servico-ia vem de `URL_SERVICO_IA` (padrão `http://127.0.0.1:8000`); o backend consulta `<URL_SERVICO_IA>/health`.

## Variáveis de ambiente (sem valores; ver `.env.example`)

| Variável | Uso |
|---|---|
| `PORTA` | porta HTTP; lida em `src/index.ts` |
| `CAMINHO_BANCO` | caminho do SQLite; **ainda não usada** nesta task |
| `URL_SERVICO_IA` | endereço base do servico-ia; padrão `http://127.0.0.1:8000`; lida em `src/index.ts` |

O backend lê o ambiente do processo; não carrega `.env`.

## Scripts

```powershell
npm install      # usa o package-lock.json
npm run build    # compila para dist/
npm start        # node dist/index.js
```

Resposta de `GET /health`: `{"status":"ok","servico":"backend","servicoIa":{"status":"ok|indisponivel"}}`.


## Função de contrato (banco simulado em memória)

Rotas (o frontend as chama por `/api`, via proxy do Vite): `GET /contratos`, `GET /contratos/:codigo`, `POST /elaboracoes` (cria contrato a partir da mensagem), `POST /contratos/:codigo/mensagens`, `POST /contratos/:codigo/avancar-etapa`, `POST /contratos/:codigo/avancar-situacao`, `POST /contratos/:codigo/clausulas/:numero/aprovar`.

- Dados só em memória (`src/banco-simulado.ts`), com a interface `BancoContratos` (`src/banco.ts`). Ao reiniciar, voltam ao estado inicial. Sem arquivo e sem Supabase.
- Respostas do assistente: mocks por palavra-chave (`src/respostas-ia.ts`). O modo real é opcional e fica desligado: só liga com `IA_REAL=1`, `CHAVE_OPENROUTER` e `MODELO_OPENROUTER` no ambiente, e só com dados fictícios.
- Testes: `npm test` (compila e roda `node --test`).
