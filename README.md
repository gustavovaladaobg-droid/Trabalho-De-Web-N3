# Sistema Web de Tabela de Vida Ecológica e Análise de Fator-Chave (UniRV)

Entrega dos requisitos **RF001 a RF011**.

- **Frontend:** Angular 21 (componentes standalone, Signals `signal()`/`computed()`, `HttpClient`, Leaflet 1.9)
- **Backend:** NestJS 11 + TypeScript (controllers, services, repositories e módulos com injeção de dependência)
- **Banco:** PostgreSQL 14+ com o `script.sql` entregue (9 tabelas, 2 views e carga inicial), sem alterações

## Pré-requisitos

- Node.js 22 LTS (mínimo 20.19)
- PostgreSQL rodando (padrão: `localhost:5432`, usuário `postgres`, senha `postgres`)
- Internet no navegador para os mapas (Esri World Imagery e OpenStreetMap)

## Como rodar

1. Terminal 1: `./start-backend.sh`
   - cria `backend/.env` a partir do `.env.example` (ajuste `PGUSER`/`PGPASSWORD` se precisar);
   - instala as dependências, compila, cria o banco `tabela_vida` e aplica o `script.sql` se o esquema não existir;
   - sobe a API em http://localhost:3000/api (`./start-backend.sh --reset` restaura a carga inicial).
2. Terminal 2: `./start-frontend.sh` e abra http://localhost:4200
3. Windows sem Git Bash: `start-backend.cmd` e `start-frontend.cmd`.

## Estrutura

```
sistema/
├── script.sql                     # DDL + DML (espelhado em backend/database/script.sql)
├── start-backend.sh / .cmd
├── start-frontend.sh / .cmd
├── backend/                       # NestJS 11
│   ├── database/script.sql
│   └── src/
│       ├── main.ts, AppServer.ts, app.module.ts
│       ├── config/                # AppConfig, DatabaseConnection (pool pg, transações), DatabaseModule
│       ├── models/DomainModels.ts # contratos + ApiException
│       ├── dto/                   # DTOs com class-validator (ValidationPipe global)
│       ├── repositories/          # CatalogoRepository, CenarioRepository (SQL parametrizado $1, $2...)
│       ├── services/              # CatalogoService, CenarioService, LifeTableMathEngine
│       ├── controllers/           # Catalogo, Cenario, AnaliseEcologica, Infra
│       ├── middlewares/           # ErrorHandlerMiddleware (ExceptionFilter), RequestLoggerMiddleware
│       ├── modules/, routes/ApiRouter.ts, pipes/, scripts/seedDatabase.ts
└── tabela-de-vida/                # Angular 21
    ├── public/assets/             # fotos das culturas e pragas (caminhos gravados no banco)
    └── src/app/
        ├── life-table.service.ts, selecao-context.service.ts, life-table.math.ts, tsv-import.parser.ts
        └── components/            # tela-inicial-selecao, cenarios-analiticos, coleta-dados, mapa-coleta,
                                   # importar-modal, tabela-vida, tabela-media
```

## Requisitos atendidos

| RF | Tela / componente | API |
|---|---|---|
| RF001 | Assistente, etapa 1: 8 culturas com imagem, família, descrição e nº de pragas | `GET /api/catalogo/culturas` |
| RF002 | Etapa 2: pragas da cultura com fase crítica, ordem e fases do ciclo | idem (pragas aninhadas) |
| RF003 | Etapa 3: nome, responsável, área, talhões (2 a 50), amostras (1 a 100), dados experimentais ou planilha zerada | `POST /api/cenarios` |
| RF004 | Central de Cenários: acordeão de linha única, prévia de Lx, estágio crítico, Abrir Coleta | `GET /api/cenarios`, `PATCH /api/cenarios/:id/ativar` |
| RF005 | Busca, expandir/recolher, edição inline, duplicação e exclusão (bloqueia o último) | `PUT`, `POST .../duplicar`, `DELETE /api/cenarios/:id` |
| RF006 | Coleta: fases (adicionar/remover), talhões, matriz amostra × fase com Σ, Lx e variação | `PATCH .../talhoes/:num/contagem`, `PUT .../coleta` |
| RF007 | Mapa Leaflet com as 4 áreas da UniRV, polígonos dos talhões e amostras numeradas | `GET /api/catalogo/areas-unirv` |
| RF008 | Clique no mapa move o talhão (ou só a amostra), arrastar marcador, grade de lat/lng | `POST .../mover-regiao`, `PATCH .../amostras/:indice` |
| RF009 | Importar/colar do Excel (TAB, `;` ou espaços), modos substituir, acrescentar e 1 talhão | `PUT .../coleta` |
| RF010 | Tabela de vida por talhão (natural e base 1.000 ovos), alternância de 100rx, memorial | `POST /api/analise/calcular` (conferência) |
| RF011 | Tabela média ± EP, DP, MIx, %MIx e aumento populacional | idem |

Também existem `GET /api/health`, `POST /api/database/seed`, `GET /api/catalogo/culturas/:id`, `GET /api/catalogo/pragas/:id`, `GET /api/catalogo/usuarios` e `GET /api/cenarios/:id` (com a análise completa).

## Decisões de cálculo (conferidas com `dados.pdf`)

- **Contagens:** em cada fase imatura conta-se os indivíduos mortos naquela fase; no Adulto, os sobreviventes. `Lx` é a soma acumulada da fase até o Adulto. Talhão 1: L0 = 101, mortalidade 64,36%, K = 0,4480.
- **Tabela média:** médias de lx e dx padronizadas para 1.000 ovos. Cenário 1: mortalidade 73,36% ± 3,71%, K̄ = 0,5745, MI do Ovo = 19,83%.
- **100rx modo planilha:** usa o L0 do Talhão 1 como referência fixa, como a planilha faz.
- **Estágio crítico (Podoler & Rogers):** maior inclinação b de kx sobre Ktotal entre os estágios com correlação significativa (p < 0,05). Resultado: Cenário 1 = Ovo, Cenários 2 e 3 = Ninfa 1, iguais às telas do enunciado.
- **Fases sugeridas por praga:** derivadas da ordem taxonômica (Hemiptera: ninfas; Lepidoptera/Coleoptera: larvas e pupa), sem alterar o `script.sql`.
- O frontend recalcula tudo com Signals e confere o resultado com o `LifeTableMathEngine` do backend (selo "Conferido" nas abas 2 e 3).

## Fora desta entrega

Abas 4 a 7 (RF012 a RF018). O `LifeTableMathEngine` já calcula matriz de k com EP, Pearson (r, t, p), regressões com ANOVA e o estágio crítico, disponíveis em `POST /api/analise/calcular`.
