# frontend

React + TypeScript + Tailwind CSS 4, com Vite. Nesta task (T-003) tem uma página que mostra o status do backend e do serviço Python.

- Porta de desenvolvimento: 5173.
- O Vite redireciona `/api/*` para `http://localhost:3000` (backend), removendo o prefixo `/api`. O frontend nunca chama o serviço Python diretamente.

## Variáveis de ambiente

Nenhuma obrigatória.

## Scripts

```powershell
npm install
npm run dev      # servidor de desenvolvimento
npm run build    # gera dist/
npm run preview  # serve o build
```

O `build` roda `tsc --noEmit` (checagem de tipos) antes do `vite build`.
