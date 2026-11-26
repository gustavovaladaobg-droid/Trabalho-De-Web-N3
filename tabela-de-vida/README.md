# tabela-de-vida (frontend Angular)

SPA em Angular 21 (componentes standalone + Signals) do Sistema Web de Tabela de Vida Ecológica.
Consome a API NestJS em `http://localhost:3000/api` via `HttpClient`; nenhum catálogo ou cenário fica fixo no código.

- `npm install` e `npm start` sobem em http://localhost:4200 (ou use `../start-frontend.sh`).
- Estrutura principal em `src/app`: `life-table.service.ts`, `selecao-context.service.ts`, `life-table.math.ts` e `components/`.
