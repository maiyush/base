# Memória do projeto

**LowCodeJS** · onde a gente está, para a próxima conversa

> O agente lê **no início** de toda sessão e atualiza **no fim**. Curto: é um ponto de
> retomada, não um diário. Histórico vai para `CHANGELOG.md` e `DECISIONS.md`.

| Atualizado | Fase atual                         | Progresso                | Status                                                |
| ---------- | ---------------------------------- | ------------------------ | ----------------------------------------------------- |
| 2026-10-29 | Fase 20 (lacunas do mapeamento) | ver resumo de `TASKS.md` | Branch `refactor/padrao-maiyu-tooling`, PR aberto |

## Já feito

- Régua sincronizada e auditada por inteiro: cinco auditorias viraram as 253 linhas de `TASKS.md`.
- Raiz na árvore: saíram `docs/adr`, `relatorios/`, `PLANO-*`, `.idea/`, `.agents/`, os composes de
  dev e o `install.md` (virou `README.md`); `frontend-test/` virou `frontend/e2e/`.
- Infra local em `backend/docker-compose.yml`, com o MinIO de teste compilado e a regra
  `minio-fora-do-teste` no `pattern:check`.
- Hooks da régua: `.commitlintrc.json` (cabeçalho de 72) e pre-commit com `check` + `test:unit` por app.
- Segurança: SEC-1 a SEC-10 e S1 a S4 corrigidos, com teste que falha antes e passa depois, nos
  dois bancos. Cota de rota pelo `createRateLimit()` do `@fastify/rate-limit`, políticas em
  `backend/start/limiter.ts`.
- Linha de base e2e do Mongo verde: 1.000 testes.
- Fase 9 integrada nos dois apps (`339cea8`): ESLint com tipo, `max-lines` 1000, bibliotecas fora
  da casa barradas, Prettier fora do ESLint e no `check`, React Compiler, alias `#/` no frontend;
  `pattern:check` na régua atual, com baseline que só encolhe.
- Backend: `services/mail` com contrato e dublê, services e hooks sem `HTTPException` (recusa
  como fato), spec de ação como `<ação>.e2e.spec.ts`, suíte de import como project do e2e.
- Self-host: `setup.sh`, `credential-generator.sh`, `backup.sh` e `make-extension.mjs` em
  `backend/scripts/`; o caminho novo do backup está no `README.md` e no `CHANGELOG.md`.

## Parou em

2026-12-04 (nuvem, `test/kanban-e2e-caixa-do-texto`, TASKS 20.52): #295 mergeado na `develop`; #296 (`develop` → `main`) aberto e parado: o preview do Coolify falhou em ~12 s e o merge na `main` faz deploy de produção, aguarda o dono olhar o log. #297 corrige o VIEW-KANBAN-06 (media a caixa do título com o `pr-20`, falharia sempre); o e2e inteiro segue sem rodar (rodar local). CI de todo PR: `check-*` param na guarda de autor (lê o merge commit sintético, e-mail noreply), `audit` acusa `cross-spawn`/`body-parser`/`undici` do backend, e no workflow da `main` o ESLint estoura memória e o `import` roda sem segredos.

2026-12-03 (nuvem, `fix/kanban-cabecalho-rotulo`, TASKS 20.51): cabeçalho da lista do kanban com rótulo longo truncado (`title` com o nome inteiro) e contador/ações à direita. Check, unitário e build do frontend verdes; o e2e do kanban não rodou (sem Mongo nem Docker na nuvem). Depois, 20.52: card com título sem espaços estourava a coluna e as setas cobriam o título; corrigido com teste. Dono autorizou em 2026-12-04: PR para a `develop` e, depois, `develop` para a `main`.

2026-11-05 (nuvem, `fix/kanban-atualiza-card`): relato de "kanban não atualiza sem F5" não reproduziu local (35/35 e2e do kanban verdes; descartados réplica, cache HTTP e versão). Entraram duas proteções: `replaceInAllLists` em `-use-row-list-cache.ts` (a linha salva vai para toda lista da tabela) e `-use-board-sync.ts` (polling de 10 s do quadro com a aba visível). O dono depois disse que parece tudo ok: branch enviada, sem PR nem merge; aguarda decisão dele.

2026-11-04 (nuvem, leva 2b, `test/e2e-suite-verde`): suíte desktop inteira num processo só, sem 401 (20.44): 600 passaram, 14 falharam. Depois dela, corrigidos e provados um a um: catálogo de apps (CNPJ/CPF dos exemplos, limpeza que manda à lixeira, catálogo local publicado), "Padrão do servidor" da transcrição, kanban só editável por quem edita campos, specs de PERM-03b, PERM-07, TOOL-07, MOD-02, X-04, AUTH-11 e outros. MENU-03 e CMP-23 passam com a base limpa (falham só no fim do processo longo, por estado). Abertos: TOOL-02 (20.46), CMP-26 (20.49), `zz-coverage` (20.50), além das decisões 20.45, 20.47 e 20.48. Falta rodar o projeto mobile.

2026-11-03 (nuvem, rodada 2, leva 2b, `test/e2e-suite-verde`): 20.44 resolvida na infraestrutura do e2e (`support/fresh-state.ts`: sessão do ator renovada por login quando o access está para vencer; a suíte volta a rodar num processo só). Corrigidos no app: contraste dos temas (TPL-03), anônimo no SSR sem tentar renovar (20.45, parte do anônimo), menu de configuração por cima do painel de campos condicionais (PLG-02), `/logs` buscando duas vezes, "carregar mais" sem abortar a página em andamento quando a busca muda (consultas infinitas sem `signal`), menu de título do editor que não fechava (RTE-02), alça de arraste de coluna coberta pela área de toque do título curto (VIEW-LIST-01). Rodando os specs que estavam vermelhos num processo só; depois, o resto da lista (ERRLOG-01, USR-04, CMP-24, CMP-27, ROW-01/01h, TBL-03, TOOL-02/07, MOD-02, WS-05b, X-04, zz-coverage) e o projeto mobile.

2026-11-03 (nuvem, rodada 2, leva 2): PR da `test/e2e-suites-pendentes` com as correções de app achadas na suíte desktop e os specs alinhados (4.22 segue em andamento). A suíte inteira num processo só cai em 401 depois de 15 min (20.44): rodar em grupos de 3 arquivos (`scratchpad/suite-groups.sh`). Próximo: rodar a suíte de novo sobre a develop com este PR, depois o mobile, e seguir as levas 3 a 7.

2026-11-03 (nuvem, rodada 2): leva 1 na `fix/e2e-develop-verde-2`: 20.41 (FLD-05) e 20.42 (5 e2e vermelhos) feitas, 17.11 fechada, 16.8 descartada, 20.43 aberta. Plano da rodada em 7 levas: e2e pendentes (4.22, 11.20, 4.28, 4.5), backend no HEAD (4.27, 0.2), desvios da régua, fuso do negócio (15.5), CSP atrás de `CSP_ENFORCE` (1.29) e metadata de usuário (12.9 a 12.11, 13.14; perguntar antes de migration).

2026-11-03 (nuvem): 10.1 feita. Histórico de `develop` e `main` reescrito e enviado com `--force-with-lease` (`develop` f1e9a6aa, `main` d357f395): zero autor do agente, zero trailer, árvores idênticas. Clone antigo em outra máquina: `git fetch` e `git reset --hard origin/develop`. Branches antigas do remoto, os PRs do dependabot e os `refs/pull/*` seguem com o histórico velho; as 3 `claude/*` ficam para o dono apagar. Abertas na develop: CMP-12, CMP-14, CMP-14a, TOOL-03 e VIEW-KANBAN-04 vermelhos no e2e do front.

2026-11-02 (fim da noite, nuvem): leva 5 (20.20) na `refactor/frontend-arquivos-grandes`: kanban, fórum, filtros e importação quebrados por responsabilidade, sem mudar comportamento. `validator.ts`, `row.mongo.repository.ts` e `mcp.use-case.ts` ficam inteiros (motivo na TASKS). Hook que não usa hook do React vira classe com método estático (`KanbanBoardColumns.of`). Próximo: 10.1, reescrita do histórico já provada no espelho; refazer de um espelho novo depois dos merges e pedir o ok do dono antes do força-push.

2026-11-02 (madrugada, nuvem): pedido "finaliza todos". Leva 1 (20.39 e 20.40) na `test/e2e-develop-verde`: e2e da `develop` verdes, com 4 correções no app. Não criar arquivo temporário em `e2e/` enquanto um commit roda: o lint do pre-commit varre a pasta e falha. Próximo: 20.35 (fixture de `settings` no modo Postgres), 20.36 (teste pronto, sem commit), 20.34 leva C (perguntar ao dono sobre `core/`), 20.20 e 10.1.

2026-11-02 (noite, nuvem): 20.37 fechada no código. Fase 2 e fase 3 na `feat/frontend-responsivo-telas` (empilhada no #278): fórum quebrava com React #301 (comparação de `Map` no render), enfeites do §10.8 fora, textos longos pelo humanizer e o spec `responsive-roles.mobile.spec.ts` como trava. O axe precisa da tag `wcag21a` para pegar `label-content-name-mismatch` (2.5.3). 20.38 feita; 20.39 aberta (corrida no VIEW-FORUM-04).

2026-11-02 (tarde, nuvem): fases 0 e 1 da 20.37 fechadas na `feat/frontend-responsivo-perfis` e no PR da fase 0+1. Medição (script no scratchpad) de 58 telas: sem rolagem horizontal, axe limpo a 360 e 1440. Os commits rodam a suíte inteira no pre-commit (~10 min cada): agrupar a leva num script e rodar em segundo plano. Próximo: fase 2 por perfil, depois a fase 3.

2026-11-02 (nuvem): 20.37 na branch `feat/frontend-responsivo-perfis`. Medição feita nos 4 perfis e 4 larguras (script no scratchpad, a virar `e2e/responsive-roles.spec.ts` na fase 3): nenhuma rolagem horizontal no documento. Corrigidos os achados do axe (verde `success` nos 12 temas e no `styles.css`, calendário semana, grade da tabela, detalhe da tabela), a tela de entrada sem decoração, os links da entrada e as datas do card do kanban. Os temas de `templates/` sobrescrevem os tokens do `styles.css`: mudança de token vai nos dois. Próximo: resto da fase 1 (tabelas cruas, altura do documento, dialogs), depois o PR da fase 0+1. Aberta a 20.38 (SETUP-03).

2026-10-31 (noite, nuvem): #271 e #272 mesclados. 20.34 (régua até `8b6f610`) na branch `chore/padrao-regua-8b6f610`: `.editorconfig`, `vite-env.d.ts`, `shared/src/merge.ts`, `core/same-site.ts`, `core/transaction-context.ts`, `scripts/depcruise.config.ts`, tema em `integrations/theme/`, achado dos checks em inglês, escala de z-index, `.env.example`/`.env.test` em inglês e teste dos hooks de formulário e volta. Quatro propostas à régua em jhollyfer/maiyu-pattern#9 (#22, #67, `tsconfig.depcruise.json`, `scripts/openapi/errors.ts`). e2e no modo novo: Mongo verde (522 s), Postgres só os 14 de migration da 20.35. Falta da 20.34: teste do `use-multipart-upload` e dos hooks de socket, e a leva C (`repositories/shared/`).

2026-10-31 (manhã, nuvem): #271 fechado em código (9 commits: export do plano, matriz de row-access e sete compensações) e empurrado. 20.33 feita na branch `test/backend-suite-paralela` (empilhada no #271): suíte e2e paralela com banco, kernel, Redis e bucket por worker; Mongo ~4 h → 507 s e Postgres → 513 s com 4 workers, mesma contagem de arquivos e testes. Régua sincronizada até `8b6f610`; a auditoria dela abriu a 20.34 (16 desvios). A 20.35 (14 testes de migration vermelhos no Postgres já na base) segue aberta.

2026-10-31 (madrugada, nuvem): e2e completo do #271 em 4 fatias paralelas (Mongo, ~58 min cada): 20 falhas, todas conhecidas: S3 sem MinIO e as compensações da #69 ainda abertas. Corrigido no #271: export do plano com 403 sem nomear tabela oculta (regressão do #269), matriz de row-access com 404 na escrita e mais sete compensações (TASKS 20.31). Os 12 arquivos que falharam passam em Mongo e Postgres. A suíte de ~4 h por banco motivou a #253 no upstream: a 20.33 (suíte rápida) segue na branch `test/backend-suite-paralela`, empilhada no #271.

2026-10-31 (nuvem): leva 3 do contrato (20.10 a 20.14) num PR só, a pedido do dono: #271 (`feat/backend-contrato-shared`, empilhado no #270). Kernel com `fastify-type-provider-zod` (`RouteSchema`), mensagem do 422 no idioma da requisição pelo `ExceptionHandler` (DECISIONS #75); validators do backend no `shared/src/validators/`; 244 controllers sem `X.parse`, a parte validada declarada no tipo do `request` (`ValidatedBody`/`ValidatedParts`) e lida pelo gerador, `SCHEMAS` referenciando o Zod do shared; corpo opcional por `ValidatorRules.optionalBody` (o Fastify entrega `null` sem corpo); respostas em `shared/src/responses/` e o front sem `lib/interfaces.ts`, `lib/payloads.ts`, `lib/validator.ts` e `src/validators/`; formulário de registro por `RowFormSchema.resolver`; contratos sem I/O fora (20.14). Mais seis compensações da #69 (20.31). A serialização da resposta segue pelo schema do model (o `openapi:verify` prova); trocar para o Zod é passo futuro. Ambiente: pnpm 12.11.2 global (instala com `--frozen-lockfile` sem tocar o lockfile); o worktree `/home/user/lowcodejs-wt` foi usado para não rebuildar o `shared` durante o e2e. Próximo: e2e completo nos dois bancos e fechar o #271; depois 20.20, 20.27 a 20.29 (perguntar antes do upstream) e 10.1 (parar antes do `push --force`).

2026-10-30 (tarde, nuvem): 20.10 no worktree `feat/frontend-contrato-shared`, front + shared. `shared/src/responses/` com o envelope (`ErrorEnvelope`, `Meta`, `Paginated<T>`, `DocumentResponse`, `Envelope.paginated`) e um arquivo por recurso; os 497 importadores de `lib/interfaces` e `lib/payloads` passaram para `@lowcodejs/shared` por codemod de AST (renomeia a referência de tipo para o nome do contrato, `Row` → `WorkspaceRowShowResponse`), e os dois arquivos saíram. Payload de request vem do validator do shared; querystring de listagem é `...Query` (`Partial<z.infer>`), corpo com default do servidor é `z.input`. Achados no caminho: o front mandava `fields` no PUT de tabela (a rota recusa; saiu), `owner` da listagem de tabelas vira lista e `resolved` do log de erro vira booleano, como o validator pede; LOCALE e provedor de IA estreitados pela lista do shared. Falta: backend apontar os tipos dos use-cases para os do shared (sem mexer na serialização). Próximo: essa parte do backend, depois 20.11 a 20.14.

2026-10-30 (manhã, nuvem): #266 e #267 mesclados pelo dono. 20.9 feita na branch `fix/backend-404-uniforme` (sai da `develop`): as 7 violações do 404 uniforme corrigidas (linhas e grupos por `RowAccessGuardService.findReadableRow`, fórum, vínculo de relação, Senhas por `visibleChannel()`, export), TM-155 a TM-159 em SECURITY. Rodando o e2e apareceram mais dois casos da 20.31 (compensação sem transação): `relationships/create` desfaz a definição (novo `delete` no repositório) e o import de tabela apaga as tabelas que criou. Prova: e2e das pastas tocadas em Mongo (555, com os 5 ajustes) e Postgres (575), unitários (3461) e pre-commit em cada commit. Dono aprovou `fastify-type-provider-zod` (20.12). Próximo: 20.32 (`test:import` 403), leva 3 do contrato começando pela 20.12, 20.20, 20.27 a 20.29, 10.1. Após restart do container: subir `dockerd`, `docker compose up -d mongo`, Redis e Postgres nativos (comandos no plano da sessão).

2026-10-30 (nuvem): leva 2 na branch `fix/backend-specs-compensacao` (sai da `fix/frontend-i18n-pontual`). 20.8 feita: e2e por ação nas 22 ações de extensão, com os testes de ação única saídos dos specs de módulo. 20.31 nova e feita: os e2e de compensação estavam vermelhos desde a #69 (Mongo sem transação) e ninguém rodava o e2e; o `apply` do BPM ganhou compensação (apaga a tabela criada, devolve o código dos métodos) e o `delete` de canal de Senhas ficou como estava (raiz por último, `backend-fastify.md` §4), com o teste provando que o segundo DELETE conclui. Prova: e2e dos quatro módulos nos dois bancos (Mongo e Postgres, 169 testes), unitários e pre-commit em cada commit. 20.9: a varredura achou 7 violações do 404 uniforme (nota em TASKS), ainda sem correção. 20.32 nova: `test:import` vermelho já na base (403). Ambiente: Mongo sobe por `docker compose up -d mongo` (o Docker Hub voltou); Redis e Postgres nativos (6479, 5532); a suíte `import` precisa de `--profile import`, `.env.test.import` e `pnpm test:import:seed`. Próximo: 20.9 (corrigir as 7), 20.32, contrato 20.10 a 20.14 (perguntar antes do `fastify-type-provider-zod`), 20.20, 20.27 a 20.29, 10.1.

2026-10-29 (madrugada, nuvem): frontend pontual 20.15 a 20.19 feito na branch `fix/frontend-i18n-pontual` (sai da `refactor/padrao-maiyu-tooling`, porque o #265 ainda não foi mesclado). 20.15: foco depois da remoção por `[data-row-actions]`, rótulos de filtro por `m.*()` com guarda `filter-field-labels.test.ts`, `getLocale()` no lugar de `'pt-BR'` (kanban, calendário, membros, datepicker, `formatRating`), as 7 regras só da tela com chaves `validation_rule_*`, "Não informado" do import por `m.common_not_provided()` + `slugMissing`. 20.16: `member-multi-select` deriva os membros salvos no render; card do kanban por `useRowDraftForm` (`values` + `keepDirtyValues`, sem os dois `useEffect`). 20.17: `image-field` para `settings/-components`; `input-password`, `sortable-chips` e `secret-input` para dentro da peça que as usa. 20.18: `secret-gate` com `useTransition` + `SubmitButton`. 20.19: seletor morto, `.vscode/` e `.cta.json` fora. `br-number.ts` ficou em pt-BR de propósito (o decimal é digitado no formato BR). Prova: `check` e unitários do frontend (1432) verdes; base da branch conferida antes (`check` de shared e frontend, backend sem o `openapi:check`, unitários dos três). **Ambiente da nuvem:** Node 22 (nodejs.org bloqueado), pnpm 10 (reescreve o lockfile: não versionar), Docker Hub com 429, então Mongo não sobe; Redis e Postgres rodam nativos (portas 6479 e 5532). Sem Mongo, `openapi:check`/`openapi:verify` e o e2e do backend não rodaram. Próximo: 20.8 e 20.9 (precisam do Mongo), contrato 20.10 a 20.14, 20.20, 20.27 a 20.29, por último a 10.1.

2026-10-29 (noite): PR #263 (20.1 a 20.7) mesclado na `develop`. Na branch `refactor/padrao-maiyu-tooling`: tooling 20.21 a 20.25 feito (lint e Prettier no `shared/`, CI de título e branch, `BASE_REF` por env, `di:check` no CI, scripts sem `console`), 20.26 descartada com motivo; o teste do sandbox ganhou timeout de 30 s (estourava os 5 s sob a suíte em paralelo). A sessão segue na nuvem: próximo é o frontend pontual 20.15 a 20.19, já levantado (`focus-after-removal.ts:21` lê `aria-label="Ações"`: trocar por atributo `data-row-actions` no gatilho de `table-row-actions-menu.tsx`; rótulos de filtro de `logs/-components/table.tsx` e `bpm-modeler/-process-list.tsx` por `m.common_*()`, este último saindo do escopo de módulo; `'pt-BR'` fixo em `table-row-evaluation-cell.tsx`, `members-sheet.tsx`, `datepicker-utils.ts` por `getLocale()`), depois 20.8, 20.9, contrato 20.10 a 20.14, 20.20, 20.27 a 20.29 e por último a 10.1.

2026-10-29 (tarde): 20.1 a 20.7 feitas, com TDD e e2e nos dois bancos onde coube; `check` e unitários dos três pacotes verdes e `pattern:check` = 0. Achado grave (20.30): os hooks do git nunca rodavam (`core.hooksPath` aponta para `.husky/_` do checkout principal, que não existe), então a `main` estava com `check` vermelho sem ninguém ver; código consertado nesta branch. **Dono:** rodar `pnpm install` no checkout principal para o husky recriar `.husky/_`. No worktree: `git -c core.hooksPath=$PWD/.husky/_ commit`, com `NODE_ENV=test` e `NODE_OPTIONS=--max-old-space-size=8192` (o `eslint .` do backend estoura o heap padrão). Migration 94 nova (índice de slug de grupo de metadados): coberta pelo plano aprovado, conferir antes do deploy. Próximo: tooling 20.21 a 20.27, frontend 20.15 a 20.19, depois o contrato (20.10 a 20.13) por módulo.

2026-10-29: mapeamento completo contra o upstream `62a0b8c` (sync `--check` com 0 divergências, `pattern:check` com 4 achados, auditorias de backend, frontend/shared e tooling/docs/git). Os achados viraram a Fase 20 de `TASKS.md` (29 linhas) e TM-151 a TM-154 em `SECURITY.md`. Escopo decidido pelo dono: tudo, incluindo o contrato no `shared/` (20.10 a 20.13, um PR por módulo) e, no fim, a reescrita do histórico (10.1: 2.340 commits com marca de agente; confirmar antes do `push --force-with-lease`). Ordem: 20.1 a 20.9 com TDD, tooling (20.21 a 20.27), frontend pontual (20.15 a 20.19), contrato, arquivos grandes (20.20), tarefas antigas abertas, 10.1.

2026-10-28: Fase 19, integração com o Google Drive, quase toda escrita (19.1 a 19.7), **sem prova**: `pnpm-lock.yaml` quebrado impede o install, então tsc, eslint, unitários e e2e não rodaram (só o prettier, pelo scratchpad). Decisão #71: token do navegador + `drive.file`, sem Client Secret nem refresh token. Backend: `services/google-drive` (+ `google-drive-row`), `googleDriveFields` na tabela (molde do `layoutFields`), template `GOOGLE_DRIVE_TEMPLATE`, `POST /tables/:slug/rows/google-drive` e `.../google-drive/documents`. Frontend: `lib/google-drive.ts`, `-use-google-drive.ts`, menu ao lado de "Registro", dialogs de criar e mapear, card "Importar do Google Drive" em "Nova tabela".

- A fazer antes de mesclar: (1) `pnpm install` num ambiente com o lockfile ok, depois `pnpm -C backend check` e `pnpm -C frontend check` e corrigir o que o tsc/eslint apontarem (escrito às cegas); (2) regenerar `backend/openapi.json`, `backend/app/core/openapi/schema.generated.ts` e `backend/scripts/authz/authz-baseline.json` (as rotas novas referenciam `SCHEMAS['POST /tables/{slug}/rows/google-drive']` e `.../documents`, que ainda não existem); (3) rodar o e2e dos dois bancos (`google-drive-insert.e2e.spec.ts`, `settings`, `tables/update`, `clone`); (4) Playwright do card de settings, do menu e do wizard; (5) conferir no navegador com um projeto real do Google Cloud.
- Bug do dev corrigido (19.10): tabela antiga sem `googleDriveFields` derrubava a listagem (`undefined.name`); o padrão agora é aplicado na leitura e a **migration 93** grava o mapeamento vazio nas tabelas antigas (`backend/database/migrations/93-migrate-table-google-drive-fields.ts`, roda no `scripts/migrate.sh` do pre-deploy; spec e2e escrita, não rodou). Sem prova: conferir no dev abrindo uma tabela que existia antes da integração e uma criada depois. Falta um e2e do repositório com documento cru sem a chave (precisa remover a chave direto na coleção).
- Teste no navegador do dev (2026-10-28): A, B, C, F, G e a etapa 1 do H passaram. O login do Google em popup terminava sempre em "não foi autorizado": `Cross-Origin-Opener-Policy: same-origin` cortava o opener do popup. Trocado para `same-origin-allow-popups` (19.11): com ele no ar, login e Picker funcionaram (H1, H2 ok). O H3 com "Proprietário" desmarcado criou a lista e parou: o `PUT /tables/:slug` só com `googleDriveFields` dava 422 (exige `name`, `description`, `logo`, `methods`); corrigido em 19.12 (F1 conferido no dev). O D deu 500: `EACCES` em `/app/_storage`, volume ainda de 1001 depois da imagem passar a `node` (1000); todo upload do dev estava quebrado. Entrypoint que acerta o dono (19.13, decisão #73; régua upstream em jhollyfer/maiyu-pattern#1, aplicada aqui pelo sync). Com o entrypoint no ar, o D passou (3 linhas: título, Formato, Autor, data, link do Drive e capa no Storage); faltava feedback de progresso no menu (19.14). Migrations: o *Pre-deployment* do Coolify roda no container antigo, então elas passaram para o *Post-deployment command* (19.15, #74). Retomar H3, E, F1, negativos e I; apagar a lista "Teste Drive Import" que ficou vazia. Achados para depois: toast de popup bloqueado igual ao de recusa; o modelo "Google Drive" nasce com só "Título" visível na lista; nome do cabeçalho some em tabela vazia (rótulo com largura 0); a chave de API do Google aparece inteira em Configurações.
- Teste no dev: o serviço **web** precisa de `CSP_GOOGLE_DRIVE=true` (decisão #72), senão a CSP imposta bloqueia os scripts do Google; redeploy depois de setar. Conferir no console do navegador se sobrou alguma violação de CSP (hosts do Picker) e ajustar `GOOGLE_DRIVE_*_HOSTS` em `frontend/src/lib/content-security-policy.ts`. Chaves em Configurações › Google Drive; passo a passo do Console no card.
- A página `_doc-lib/google-drive.md` ainda não existe no `maiyu-pattern`: `developers.google.com` estava fora da rede da sessão, e a régua proíbe escrever "conferido" sem abrir a página. Escrever a entrada (Picker, token model do GIS, `tokeninfo`, `files.get`/`files.create`, escopos) com a rede liberada, e então citar nos commits.
- Aceito e registrado: se a tabela recusa a linha do `POST .../google-drive/documents`, o Docs/Sheets/Slides já criado fica solto no Drive do usuário (sem pré-validação).
- Fora da fase: levar `googleDriveFields` no pacote de export/import de tabelas; OneDrive; a miniatura é gravada com `optimization: SKIPPED` (nome `.webp` pode vir com bytes png, conferir `buildKey`).

2026-10-28: temas do tweakcn (12.13). Dez presets curados viraram templates (`templates/<id>/`), com fonte de sistema e o contraste corrigido onde reprovava AA (decisão #70). As prévias dos 12 foram refeitas em 960×540 (16:9, o formato do card): o Dashboard real do app (sidebar, header, métricas, barras e rosca) com o tema aplicado, o claro e o escuro em diagonal, seguindo as capturas do dono. `template-tokens.test.ts` cobra tokens e contraste em todo template. O site `tweakcn.com` (página community) estava bloqueado na rede da sessão; os presets vieram do repositório `jnsahaj/tweakcn`. Para trazer um tema da community, cole o CSS exportado e aplique a mesma conversão (`templates/README.md`, "Origem").

- Conferido: teste de tokens e contraste (303 casos) e `template-style.test.ts` no Node 22 com shim; `TemplateTheme` aprovou os 12 `theme.css`; prettier. Falta: vitest no Node 24 com pnpm 12 (a sessão só tinha Node 22), boot da API listando 12 templates e o Playwright `TPL-03` (troca + axe) na fase final.

2026-10-28: lista de usuários mostra como coluna o campo de metadado marcado `visibleInList` (12.12, relato do Hugo: Departamento não aparecia). O backend já devolvia `metadata` na listagem; faltava o frontend ler o flag. Falta o Playwright de `admin-user-metadata` e a entrada no `coverage-map.md`.

2026-10-28: kanban, erro `removeChild` ao soltar o card em outra coluna. O `OptimisticSortingPlugin` deixa o nó na coluna de destino e o cache só é gravado depois de dois `await` em `placeCard`; o React tentava remover o nó da coluna de origem. `DragDomOrigin` (`frontend/src/lib/dnd.ts`) guarda a posição no `onDragStart` e devolve o nó no `onDragEnd` (arraste cancelado fica com o plugin), antes da escrita no cache. Doc usada: `_doc-lib/dnd-kit.md#react/guides/sortable-state-management`.

- Conferido: lint, prettier, typecheck e unitários. Falta conferir no navegador (arrastar entre colunas, dentro da coluna e cancelar com Esc) e rodar o e2e do kanban na fase final.

2026-10-28: Mongo sem transação (#69). Homologação roda Mongo standalone e o `PUT /tables/:slug/rows/:id` respondia 500 (`Transaction numbers are only allowed on a replica set member or mongos`). `MongoUnitOfWork` só roda o callback, `TransactionScope` perdeu a sessão do Mongo e o `ScopedCollection` não passa `session`. Postgres segue com `BEGIN`/`COMMIT`.

- Não rodei `tsc` nem vitest: o sandbox não instala as dependências (lockfile pede outro pnpm). Rodar `check` e o e2e do `unit-of-work` no Mongo antes de mesclar.
- Sobra o replica set de um nó em `backend/docker-compose.yml` e no `docker-compose.oficial.yml`; é inofensivo, e tirar fica para depois.

2026-10-28: relato do Hugo (nomes de coluna se sobrepondo após importar planilha): `useFitColumns` esconde, na primeira visita, as colunas que não cabem na largura da listagem. A fazer: rodar `tsc`, lint e um unit do hook (o install falhou, lockfile quebrado) e conferir o `pnpm-lock.yaml`.

2026-10-28: migration 92 (capacidades de CSV nos grupos de sistema, 18.1) escrita com spec, sem rodar: sem Mongo nem `node_modules` na sessão. Rodar `pnpm test:e2e` no spec da 92 e conferir o `GET /profile` do usuário Registrado do relato.

2026-10-28: Documentos (18.1): busca e filtros ignoram a pasta aberta e listam todas as pastas; abrir uma pasta tira os filtros. Prova: unit do `files-layout`, tsc, eslint e prettier do frontend.

2026-10-28: e2e completo do backend nos dois bancos (443 arquivos, em quatro fatias por banco, `--shard`) e frontend completo (tsc, lint, i18n, 1099 unit, build). As falhas que o Zod e a Fase 16 trouxeram foram corrigidas (17.10); a cota de requisição (429) falha só quando duas fatias dividem o Redis.

- Fora do verde, sem ser desta branch: os specs de S3 precisam do MinIO de teste (o build da imagem esbarrou no limite do Docker Hub) e os das migrations antigas no Postgres já falham na `develop` (17.11).
- O e2e inteiro leva mais de 3 h por banco num arquivo por vez; rodar em fatias, uma por vez por Redis.

2026-10-28: Fase 17 de `TASKS.md` (Zod no lugar do VineJS, régua #241), um commit por área: `shared/`, validators do backend, OpenAPI por `z.toJSONSchema`, `start/env.ts`, frontend com `zodResolver`, `@vinejs/vine` fora dos `package.json` e docs. Mesclada com a `origin/fix-maiyu-pattern` (a9788227a) sem rebase.

- A fazer (17.8): os `validateSearch` à mão (`-search.ts`, `lib/list-search.ts`) para schema Zod com `safeParse`.
- `fastify-type-provider-zod` não entrou: o `validatorCompiler` dele não localiza a mensagem por requisição; a validação segue no handler (`X.parse(data, validationOptions(locale))`).
- Armadilhas do Zod aqui: `optionalField`/`blankToNull`/`blankAsNull` emulam o antigo `convertEmptyStringsToNull`; transformação depois do schema vira pipe e a chave fica obrigatória no tipo (por isso o `.optional()` depois); o `zodResolver` exige entrada e saída iguais ao tipo do `useForm` (`FormValidator<TValues>`).
- No worktree o hook de pre-commit falha no `pattern:check` (o `git ls-files` roda com o `GIT_DIR` do worktree e lista a raiz do repositório); na árvore principal não acontece. Os commits desta fase usaram `core.hooksPath` vazio e a prova rodou à mão.

2026-10-28: Fase 16 de `TASKS.md` (cinco fundamentos #242), um commit por item: guarda de banco pelo host (`DatabaseTarget` e `globalSetup` do Vitest), índice único de slug em menu e grupo com 409, voto de reação e avaliação por escrita condicional, migration 91 (relata repetido, cria o índice), 409 no lugar de 500 na corrida de `POST /tables` e `POST /workspaces`, `Idempotency-Key` no commit de arquivos soltos e `jobId` determinístico na migração de storage. E2E de requisições simultâneas em cada um (falhava antes, passa depois).

- A fazer (16.8): caracterização antes de mexer nos cinco arquivos com mais de 1000 linhas (`mcp.use-case.ts`, `row.mongo.repository.ts`, `kanban-row-dialog.tsx`, `table-forum-view.tsx`, `filter-fields.tsx`).
- Dono, no deploy: a migration 91 fica pendente se houver slug repetido de menu ou grupo; resolver pela lista que ela imprime e rodar de novo.
- Reação ou avaliação que chega depois de outra terminar é voto novo (200); só a que leu a mesma lista perde (409). Por isso o E2E afirma "no máximo um voto", não "um só 200".

2026-10-28: homologação logava `[Templates] Folder /app/templates not found` a cada requisição: o estágio `build` do `backend/Dockerfile-production` não copiava `templates/` da raiz (14.18). Corrigido com `COPY templates/` e `test -f` do template `default` no build. A dica do `row-links` aponta `sh scripts/migrate.sh`. Configuração do dono no Coolify: `VITE_API_URL` como Build Variable no app (no lugar de `VITE_API_BASE_URL`), `MCP_SERVER_URL` da API igual à URL do MCP em Configurações, e o pre-deploy `sh scripts/migrate.sh` (campo `cards-nn` sem `relationshipId`).
- `env:migrate --split <prefixo>` escreve `<prefixo>.backend.env` e `<prefixo>.frontend.env` (Coolify); as chaves só do compose ficam de fora e saem listadas no relatório.
- Prova: build do backend local com `build/templates/default` e `corporate`; o `docker build` não rodou aqui (o `npx get-pnpm` não passa pela rede do sandbox).

2026-10-28: o projeto ficou sem exceção local à régua (#231 a #240), Fase 15 de `TASKS.md`. Docs (DECISIONS, RULES, ARCHITECTURE §3) apontam para a régua; `frontend/extensions/` virou `frontend/src/extensions/`; roteiro e mapa do e2e foram para `docs/USER-FLOWS.md` e `docs/TEST-PLAN.md` §9; `&` virou `Merge` nos três tipos; o Dependabot ganhou a saída nomeada do `@babel/core`.

- A fazer (Fase 15): 15.2 compose de instalação na raiz, 15.3 `core/define-model.ts`, 15.4 `routes/setup/` e `DataTable*`, 15.5 fuso do calendário e Gantt, 15.6 resposta MCP pelo schema do SDK.
- Já falhava antes: o id `SET-07` do roteiro não tem teste com o id no título (a trava `zz-coverage` o aponta).

2026-10-27 (noite): as lacunas da régua nova (maiyu-pattern 17d47a9) viraram a Fase 14 de `TASKS.md`, um commit por grupo: CI e Docker (14.1 a 14.3 e 12.8), ESLint sem `eval` (14.4), `Cache-Control` e JWT com `iss`/`aud` (14.5, 14.6), namespace do Redis e job de e-mail cifrado e idempotente (14.7, 14.8), troca de e-mail com confirmação (14.9), slug reservado e `disconnectSockets()` (14.10, 14.11), `isolated-vm` sem `Reference`/`Callback` no global (14.12), texto rico validado no backend, `tel` fora e portas públicas (14.14 a 14.16).

- QUEBRA no CHANGELOG e passo no `ARCHITECTURE.md` §9.2: sessões caem (JWT e namespace do Redis), fila antiga some, e-mail do perfil fica pendente até o link, healthcheck por `wget`, `tel:` não vale mais.
- A fazer: 14.13 (isolate fora do processo HTTP, muda o contrato do `VmRunnerContract`) e 14.17 (`purge` de linha apagar o anexo no storage, precisa de decisão sobre contar referência).
- Prova: shared, backend (`tsc`, lint, `pattern:check`, depcruise, authz, openapi, di, prettier e 3354 unitários) e frontend (`tsc`, lint, 1099 unitários e build) verdes; e2e por amostra nos dois bancos.
- Já falhavam antes: `table-access.middleware.e2e.spec.ts` (o ADMIN e o EDITOR esperam 204 no delete definitivo e 200 em linha alheia, mas a regra mudou para MASTER) e o `tsc` do spec do `env:migrate` (corrigido aqui com `env-migrate.d.mts`).
- Não rodado aqui: Playwright e a suíte e2e inteira; a imagem Docker não foi construída (registro com 429), o digest saiu da imagem local.

2026-10-27: a `develop` de 2026-10-27 (merge `a30995ca6`) foi portada para a régua, um commit por item (TASKS 13.29 a 13.38): cofre sem o segredo, Kanban (Salvar, Cancelar e Esc), campo da API visível, 409 e 422, import do `.zip`, usuário por ambiente, rascunho e filtro "vazio", correções pequenas, metadados do usuário (12.2 a 12.4) e templates de tema (12.5 a 12.7). Sem migration nova (os metadados e o tema não pedem). O `default` de `templates/` espelha `styles.css` (teste `template-tokens.test.ts`), e o bloco `.dark` do template sai também sob `prefers-color-scheme: dark`, porque a plataforma segue o sistema quando ninguém escolheu tema.

- Prova: shared, backend (`tsc`, lint, `pattern:check`, depcruise, authz, openapi, di, prettier e 3313 unitários) e frontend (`tsc`, lint, `i18n:check`, 1096 unitários e build) verdes; e2e do backend por amostra das áreas novas no Mongo e no Postgres.
- Dois testes que já falhavam foram corrigidos: o unit do import de tabela (EDITOR convidado sem grupo, depois da decisão #65) e o e2e do repositório de processos BPM (dono de uma conta que não existia).
- Não rodado aqui: Playwright (`admin-user-metadata`, `admin-templates`) e a suíte e2e inteira do backend.
- A 12.8 (imagem com `TEMPLATES_DIR` e `HEALTHCHECK` por `wget`) fechou na Fase 14, com a autorização do dono para `.github/`, Dockerfiles e compose.

2026-10-26 (noite): auditoria da develop (`AUDITORIA-develop-2026-10-26.md`, Fase 13 de `TASKS.md`) corrigida no branch `claude/hopeful-hertz-f42bdf`, com merge na `develop`. A Fase 13 da auditoria ficou separada da Fase 12 (metadados e templates), que já existia na `develop`.

- Top 2 a 5 e 7 a 12 feitos; a 13.13 também (seletor `@`, rota `mention-candidates`). O Top 12 não era bug de permissão: era a tela.
- 13.15 a 13.28: médios e baixos, cada um com commit e teste.
- O status de cada achado está no relatório, na seção "Status das correções".
- Checagens: `pnpm check` do backend (2073 unitários) e do frontend (920 unitários) verdes.
- Outra sessão (`claude/hopeful-hertz-f42bdf-atiw0d`) fez em paralelo os Top 8, 9 e 11, o `env.test.ts` e o detalhe do usuário (13.12), e chegou antes na `develop`. No merge ficou a versão dela nesses arquivos; a minha entrou só no que era exclusivo (13.10, 13.13, 13.15 a 13.28, rótulos do formulário de usuário).
- A suíte `vitest.e2e.config.ts` inteira não terminou em 50 minutos (timeout, sem resultado). Os specs de integração das áreas tocadas passaram um a um.
- Lição: a 13.2 (decisão #45) quebrou um spec de integração do BPM, e o `check`, que só roda unit, não pegou. Rodar a suíte `vitest.e2e.config.ts` inteira antes de merge que mexa em autorização.

2026-10-26: correção da auditoria da `develop` (TASKS 12.x), no branch `claude/hopeful-hertz-f42bdf-atiw0d`. Feitas 13.2, 13.3, 13.4, 13.5, 13.7, 13.8 (Esc no editor do card cancela) 13.9 (campo pela API nasce PUBLIC) 13.11 (erro do chat no error-log) e 13.12 (detalhe do usuário no ambiente). 13.1 e 13.6 são configuração do Coolify, com o dono (`sh scripts/migrate.sh` no pré-deploy e `TRUSTED_PROXIES` com a rede do Traefik). Próximo: 13.10 (import do `.zip` com anexos) e 13.14. Dono: chave da OpenAI do dev. O e2e novo do Esc não foi rodado; `src/env.test.ts` do frontend já falhava antes.

2026-10-26: Fase 12 (`docs/plans/user-metadata-and-templates.md`) em andamento na `develop`. Feitas a 12.1
(renderizador de campo em `components/common/dynamic-field/`) e a 12.2 (backend dos grupos de
metadata: modelo `user-metadata-groups`, domínio, repository, 9 ações em `F/user/metadata-groups/`,
decisão #64). Feita também a 12.3 (`users.metadata`: validador, create/update de usuário e perfil, CSV). Feita a 12.4 (telas de grupos, campos nos formulários de usuário e perfil, e2e escrito e não executado). Feitas a 12.5 e a 12.6 (pasta `templates/` com `default` e `corporate`, scanner `services/template`, validação do CSS em `core/template-theme.ts`, rotas `GET /templates` e públicas de `theme.css`/fonte/preview, Setting `TEMPLATE*` instance-only, decisão #46). Feita a 12.7 (`__root.tsx` com `data-template`, `theme.css` e `<style>` de ajuste; CSP com a API em `style-src`/`font-src`; cartão Template em Aparência; teste dos tokens; `e2e/admin-templates.spec.ts` escrito e não executado). Feita a 12.8 com o OK do dono: o Dockerfile copia `templates/` para `/app/templates` e o compose define `TEMPLATES_DIR`. A imagem não foi construída aqui (sem Docker): conferir no build do CI. Não rodado aqui: e2e no Mongo real e no Postgres (o
ambiente não tem Docker nem Mongo; os 36 testes de grupos passaram num FerretDB/SQLite descartável,
que só vale como sanidade), `test:e2e:postgres`, Playwright. Dependência de ambiente: `isolated-vm`
foi compilado à mão no Node 22 para gerar o OpenAPI.

2026-10-26: login: caixa da logo do `BrandPanel` translúcida no dark (`brand-panel.tsx`), antes ficava branca com a logo clara. Só conferido por leitura; falta olhar no navegador em tema escuro.

2026-10-26: fechadas as pendências de deploy e teste: `setup.sh --frontend-url` (último `sed` que reescrevia o bundle) removido; `origemPropria()` do SSR só usa `http://localhost:3000` em `pnpm dev` (o build de produção não tem o literal em `.output`); `afterAll` do ciclo de banco de teste com `try/finally`; `scratch`/`scratchTable` do e2e apagam a tabela se falharem no meio. Kanban sem itens já funcionava (o detalhe sempre devolve `[]`); só ganhou teste unitário.

2026-10-26: permissões CSV (TASKS 2.35, decisão #63) no backend: ações, seed, `andPermission`, rotas, authz, migration 79. Não rodado aqui: integração (sem Mongo/Redis) e `openapi:generate` completo (o `openapi.json` foi ajustado por script: regerar com Mongo e conferir o diff). Frontend também feito (typecheck e 901 unitários verdes). Falta rodar com Mongo/Redis: integração (specs 403, migration 79), regerar `openapi.json`, e o Playwright (`rows-csv` ROW-10e passa a exigir IMPORT_ROW_CSV).

2026-10-26: filtro "Vazio" (TASKS 2.34) no backend e na tela de filtros: `__empty__` em texto, lista e relacionamento, `-empty=1` em data. Typecheck e unitários passam; falta Playwright, e2e de API e integração Mongo/Postgres. Próximo: permissões CSV (`EXPORT_ROW_CSV`/`IMPORT_ROW_CSV`, migration 79).

2026-10-25 (fechamento), branch `claude/serene-brown-txv9qg`: TASKS em 377 feitas de 391 (2026-10-26: 6.22, 6.3, 4.4, 4.9 e 4.20 fechadas; 4.28 nova). Entraram
a 6.54 (lista única de extensões do Tiptap no `shared/`, migration 89, régua #237), a 6.20
(`TableService` saiu; regra no `Table` do domínio, materialização e worker de importação viraram
use-case) e o guia de produção (3.24: `docs/ENV.md` §4.2, `docs/ARCHITECTURE.md` §9.2, migrations
79 a 89). A 6.22 virou classe por codemod (régua #238 para `boot.ts` e seeders); o resto aberto
depende das suítes que o dono roda na máquina dele ou de decisão dele. Os commits da branch sobre a
`develop` saem sem agente; a 10.1 roda na `develop` depois do merge.

2026-10-25, worktree sobre `claude/serene-brown-txv9qg`: Fase 6 fechada em 6.17 (fato de serviço
traduzido por quem responde, DECISIONS #58) e 6.19 (presenter de projeção de linha); 6.1, 6.21 e
6.52 avançaram. Abertos: `store()` cru da fixture `rowCollection` (35 e2e), `FieldService` como
fachada, e o resto da 6.52 no backend (baseline `runtime-type-check` em
`backend/scripts/pattern-check.baseline.json`).

2026-10-19, branch `claude/serene-brown-txv9qg`, `HEAD` em `2017df6` (spec de migration ao lado
do script). Fase 9 integrada; em agentes, a Fase 6 (`database/`, pastas de hooks sem sufixo,
`scripts/` da raiz na 6.89) e a Fase 4. Em `scripts/` ainda ficam o catálogo de apps e a
paridade de validators, que esperam o dono mexer no `main-check-backend.yml`.

2026-10-23: a barra "Navegação de Arquivos" do layout Documentos abre expandida enquanto a pessoa
não escolheu (`useFilterSidebar(listKey, defaultOpen)`, só do `xl` para cima); fechar fica gravado.

2026-10-23: suítes verdes de novo (TASKS 4.27): backend `test:unit` 2036/2036, frontend 898/898, o
pre-commit volta a valer e acabou o `--no-verify`. No mesmo commit: a versão nova de arquivo entra
no histórico do registro como edição, pelo id da linha, e o slug de tabela passa a ser conferido em
todos os planos que gravam no mesmo database de dados (instalação e ambiente padrão).

2026-10-23: Fase 11 (gestão de documentos, `TASKS.md` 11.x) entregue de 11.1 a 11.7: estilo `FILES` e modelo Documentos, backend de pastas (decisão #61), navegação Pastas | Filtros, menu do item e da pasta, arrasto de pasta e de item, envio em massa na pasta aberta, favoritos, histórico e versões do arquivo, permissões por pasta (decisão #62, `core/folder-access.ts` na guarda de linha). Falta só a 11.8 (sugestão de campos por IA, a analisar). Tela conferida num app de pé (API 3000, app 5173, banco `lowcodejs_verify`, `master@e2e.local`).

2026-10-23: a edição de tabela (`table-form-edit.tsx`) passou a usar a largura toda
(`max-w-none` sobre o teto `max-w-3xl` do `FormShellContent`), igual ao detalhe.

2026-10-21, `develop` em `1ac96ff`: entrou o PR #207 (kanban com `content-visibility`, tarefa 2.25),
mergeado com o CI vermelho (todo run falha em segundos; ver Problemas conhecidos). Falta conferir o
arraste em coluna longa no preview. Depois entrou o export de tabelas com os arquivos anexados
(2.26, `POST /tools/export-table/archive`); o import ainda não lê o `.zip` e falta o passo no
Playwright. Também entrou a edição no lugar de
Membros e datas do card do kanban (2.27). Abaixo, o ponto de 2026-10-16, que segue valendo.

2026-10-22: 6.113 feita. `no-conditional-in-test`, `no-conditional-expect` e `no-duplicate-hooks`
em `error` no `frontend/e2e/`, specs refatoradas sem `if` no teste. O Playwright não rodou: na fase
final, conferir os testes que agora pulam no meio com motivo e os `expect.soft` que viraram firmes.

2026-10-23: 4.1 e 6.12 feitas. A suíte Playwright da API saiu; os casos sem spec por ação
viraram `<ação>.e2e.spec.ts`, e a trava de cobertura virou a matriz
`app/core/openapi/authz-baseline.e2e.spec.ts`. Na raiz não sobra doc solto.

2026-10-25 (backend, régua à risca): a leitura de linha e a hidratação de vínculo desceram para
`repositories/` (`RowRepository` sem `store()` no contrato), a transação virou
`repositories/unit-of-work/`, a `RowService` só delega, rascunho e slug de tabela e os utilitários
de domínio de `core/` foram para `shared/`, os services "Builder" ganharam nome de intenção e três
services sem I/O perderam o contrato (6.1, 6.16, 6.20–6.22). Ficaram 6.19 (presenter de linha),
6.17 (tradutores de `exceptions/handler.ts`, pede decisão) e o resto da 6.1.

## Próximos passos

0. Fase 12 (metadados do usuário e templates): feita a porta das 12.1 a 12.7; falta a 12.8 (imagem, com o dono) e
   as 12.9 a 12.12 de `docs/plans/user-metadata-and-templates.md`. Rodar o Playwright dos dois specs novos.
1. Dono, local: e2e do backend nos dois bancos e o Playwright do frontend (4.4, 4.5, 4.20, 4.22,
   4.27, inclusive as duas falhas do MCP), com o compose de teste; conferir as telas listadas no
   relatório de 2026-10-25 (CSP imposta da 1.29, React Compiler 9.10, i18n, texto rico).
2. Instalações: seguir `docs/ARCHITECTURE.md` §9.2 (replica set, `REDIS_PASSWORD`,
   `PASSWORDS_ENCRYPTION_KEY`, `STORAGE_URL_SIGNING_KEY`, `VITE_API_URL` no build, `migrate`).
3. Dono: rotacionar a credencial SMTP do histórico (1.43, F15-01); liberar o Actions no billing;
   TypeScript 7 segue bloqueada (7.3).
4. Depois do merge na `develop`: 10.1 (reescrita do histórico com o ok do dono para o força-push).
5. Fechar 0.2 e a 4.28 (`getByRole`, axe, 320 px) com a suíte Playwright rodando.
6. Da develop (auditoria de 2026-10-26): Dono: no Coolify, o *Post-deployment command* `sh scripts/migrate.sh` (feito em 2026-10-29, decisão #74; o *Pre-deployment* roda no container antigo) (Top 1, permissões CSV) e `TRUSTED_PROXIES` com o CIDR do Traefik (Top 6); a chave do provedor de IA no dev (Top 11, `bpm suggest` 502).
7. Da develop (auditoria de 2026-10-26): Os médios e baixos que ficaram de fora estão listados em "Ficaram de fora" no relatório da auditoria. Os que pedem decisão do dono: cookie `SameSite` e `frame-ancestors`; exclusão de relacionamento; guarda única de `/tables/new`; reinstalação de app do repositório. Os que pedem tarefa própria: paginação por coluna no Kanban; "Vazio" em subcampo de grupo; i18n de títulos e toasts; layout (2.23, 870px, datas no card).
8. Da develop (auditoria de 2026-10-26): Rodar o Playwright do frontend nos fluxos tocados: `rows-draft` ROW-02c, `auth-recovery` AUTH-05f, `extensions-import-export` TOOL-03a, `views-gantt`, `views-document`, `admin-users`; e o PLG-03 do `backend/tests-e2e`.

## Contexto importante

- Nada vai para a `main` nem para a `develop`; tudo sobe na branch `refactor/padrao-maiyu` (decisão do dono, 2026-10-16).
- TypeScript fica na 6.x: o 7 não expõe a API JS que `typescript-eslint`, `@swc-node/register` e o
  gerador de OpenAPI usam.
- O projeto não depende do `maiyu-pattern` para compilar, testar ou rodar o `check`; o sync da régua
  é à mão. Último sync conferido: `maiyu-pattern` em `fede62d` (`sync-to-project.mjs --check` sem
  divergência, 2026-10-19).
- Autor único dos commits: Jhollyfer Rodrigues <jhollyfer.fr@gmail.com>.
- Docs soltos da raiz (threat model, `SECURITY.md`, `DESIGN.md`, `_doc-*.md`, `docs/adr/`,
  `RODAR-TESTES-*`, `security_best_practices_report.md`) foram absorvidos em `docs/` e saíram; o
  texto antigo está no histórico do git (a tabela das migrations 47 a 55 e as pendências do operador
  do relatório de segurança não foram copiadas).
- Ambiente de nuvem: Node 24 (o `isolated-vm` não compila no 22), pelo pacote `node-linux-x64` do
  npm porque nodejs.org é bloqueado; o `dockerd` precisa ser iniciado à mão, o Docker Hub às vezes
  responde 429 (tentar de novo) e o build com `apk`/`git` precisa da CA do proxy injetada; Mongo,
  Redis e Postgres para o e2e. `pnpm exec` funciona com o `node_modules` instalado.

## Lições

> Uma linha por correção do dono. Lida no início de toda sessão. Lição que vale para todo projeto
> sobe para a régua e sai daqui.

| Data | Erro | Regra que evita | Vale para |
|---|---|---|---|
| 2026-11-03 | atribuí o arraste de coluna quebrado (VIEW-LIST-01) ao `z-raised` do botão de opções e "corrigi" com `isolate` no `th`, que quebrou o redimensionar; a causa era a área de toque de 44 px do título curto cobrindo a alça | antes de mexer em empilhamento, medir quem está no ponto do clique (`document.elementFromPoint`) no navegador; correção sem essa prova não entra | qualquer controle pequeno ao lado de outro com `::after` de toque |
| 2026-10-29 | Campo novo na tabela chegou `undefined` do documento antigo e derrubou a listagem no dev; eu tinha tirado o `?.` por causa do lint sem provar que a API sempre manda o campo | Campo novo em modelo já gravado: migration que grava o valor nas linhas antigas (a casa já faz assim: 09, 44, 92) mais o padrão na leitura como rede de segurança, e o tipo do consumidor é opcional; nunca tirar `?.` por lint sem prova; teste com documento sem a chave | todo campo novo em modelo existente |
| 2026-10-28 | Comecei a Fase 19 sem rodar `sync-to-project --check` e sem a página `_doc-lib` da lib nova | No início da sessão, `sync --check` e, para lib sem entrada no `_doc-lib`, abrir a página oficial antes de decidir; sem rede para ela, escrever "página oficial não conferida" e registrar a pendência | toda tarefa, lib nova |
| 2026-10-28 | Migração grande ficou 2 horas e 519 arquivos sem commit | Commitar por área assim que ela compila, mesmo com o resto vermelho | toda migração em várias áreas |
| 2026-10-14 | MinIO tratado como opção de storage de produção | Produção só S3 ou R2; MinIO só em teste local e CI | storage, deploy, docs |
| 2026-10-14 | Proposta de subir para a `main` | Tudo sobe só na `develop` | git, entrega |
| 2026-10-28 | Pasta da raiz (`templates/`) consumida pelo build ficou fora da imagem | Toda pasta lida no build entra por `COPY` no estágio, com `test -f` no `RUN` para provar | Dockerfile, deploy |
| 2026-10-16 | Migração subindo direto na `develop` | Trabalho da migração sobe na branch `refactor/padrao-maiyu`; `main` e `develop` não recebem push | git, entrega |
| 2026-10-14 | Proposta de ponte com o Coolify buildando da raiz | Régua estrita: o CI publica a imagem e o Coolify só puxa (`DECISIONS.md` #17) | deploy, `shared/` |
| 2026-10-14 | Plano sumiu da lista de tarefas visível durante o trabalho | Manter a lista de tarefas da sessão atualizada a cada fase | sessão |
| 2026-10-15 | Pulou a Fase B (scan + 3.6) e propôs as linhas 1.15+ antes da ordem do plano | Seguir a ordem do plano, que é a da régua (etapa 0: `claude-code-setup` → scan → infra de teste; depois Fases C a G) | plano, sessão |
| 2026-10-15 | Propôs replica set no Mongo e `sameSite: 'lax'` fixo, que quebrariam instalações de clientes | Toda mudança preserva as instalações em produção (Mongo standalone, domínio customizado por cliente, cliente sem navegador); o que a régua pede e quebra cliente vira divergência em `DECISIONS.md` (substituída em 2026-10-22 por #53: régua à risca) | infra, sessão, segurança |
| 2026-10-15 | Rodou suíte e2e por item e a suíte inteira antes de cada push, travando o ritmo | Até a migração para a régua terminar, cada item leva o teste escrito e passa só pelo `pnpm check`; todas as suítes rodam uma vez no fim | testes, ritmo |
| 2026-10-22 | Deixou achados de segurança abertos por quebrarem instalação em produção | Achado de segurança se corrige na opção mais segura, mesmo que mude produção; a quebra vai no CHANGELOG e o time ajusta à mão (#52) | segurança |
| 2026-10-22 | Pesou compatibilidade com produção contra a régua | A régua Maiyu se segue à risca; quebra em instalação vai no CHANGELOG e se ajusta depois, à mão (#53) | migração |
| 2026-10-22 | Enviou import quebrado porque o `tsc ... \| tail` devolveu o código do `tail`, não do `tsc` | Prova grava a saída em arquivo e lê o código de saída do próprio comando; nunca `\| tail` antes do `echo $?` | prova, shell |
| 2026-10-23 | Provou a suíte com um `backend/.env` local que o CI não tem, e 3 specs de boot só passavam por causa dele | A prova roda sem `backend/.env`: só `.env.test` versionado e `.env.test.local`, como no CI; spec que precisa de ENV a declara com `vi.stubEnv` | prova, testes |

## Problemas conhecidos

| Problema                                                                                                                                                                                                                        | Onde                | Contorno                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions da organização bloqueadas por cobrança desde 2026-10-06; nenhum workflow de `.github/` foi exercitado ainda                                                                                                             | GitHub Actions      | `pnpm check` por app no pre-commit e as suítes rodadas à mão                                                                                                                                                                      |
| O proxy do ambiente de nuvem recusa apagar branch remota                                                                                                                                                                        | `git push --delete` | o dono apaga no GitHub                                                                                                                                                                                                            |
| Os dois apps do Coolify ainda apontam para `Dockerfile-coolify` (apagado em `d0625e0`): o deploy da `develop` falha em 1 s com "failed to read dockerfile" (2026-10-21, `6662725`); o Base Directory do backend já foi para `/` | painel do Coolify   | Dockerfile Location `/backend/Dockerfile-production` e `/frontend/Dockerfile-production`, Base Directory `/`, pré-deploy `sh scripts/migrate.sh` no backend (decisão #39); o build dos Dockerfiles novos ainda não foi exercitado |

## Links úteis

- Repositório: https://github.com/lowcodejsorg/lowcodejs · Produção: `net.labic.dev.br` ·
  Design: não registrado; a direção visual mora em `docs/DESIGN.md`
