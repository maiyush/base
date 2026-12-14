# Arquitetura do sistema

**LowCodeJS** · como as peças conversam

> Só o que é **deste** projeto. Camadas, árvore de pastas e nomes seguem
> `_standards/architecture.md`; aqui não se repete, se aponta. O contrato de cada rota
> (autenticação, permissão, payload, erros) sai de `backend/openapi.json`, gerado do código por
> `pnpm openapi:generate` e navegável em `/documentation`.

## 1. Visão geral

Plataforma low-code: o usuário cria tabelas, campos, formulários, menus e páginas pela UI, e
cada tabela vira um armazenamento de registros montado em tempo de execução.

```
Navegador ──HTTPS──▶ app (TanStack Start/Nitro, SSR) ──HTTP──▶ api (Fastify 5) ──▶ MongoDB (sistema)
    │                                                      │  ├──▶ MongoDB ou PostgreSQL (tabelas de dados)
    └──────────── Socket.IO (wss) ─────────────────────────┤  ├──▶ Redis (BullMQ, rate limit)
                                                           │  ├──▶ Storage local ou S3 compatível
                                                           │  ├──▶ SMTP (fila `email`)
                                                           │  └──▶ LLM (OpenAI compatível ou Claude) e servidor MCP
```

O repositório é um workspace pnpm (`backend`, `frontend` e `shared`) com um `pnpm-lock.yaml` na
raiz. O `shared/` (`@lowcodejs/shared`) tem o `Either`, os enums, os value objects, o `z`
(Zod) configurado com as mensagens e os validators de entrada que a tela e a API dividem
(`shared/src/validators/<módulo>/`): o controller e o formulário importam o mesmo schema, então a
paridade é estrutural. A tela que tem forma própria (seletor de arquivo, confirmação de senha,
número como texto) mantém o validator dela em `frontend/src/validators/`, e
`frontend/src/lib/validator.contract.test.ts` cobra que nenhuma chave dela fique fora do corpo da
rota. As respostas ainda não entraram (6.2 de `TASKS.md`).

## 2. Stack

| Camada                     | Tecnologia                                                                                                                                    | Versão                                                             | Doc                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| Linguagem                  | TypeScript, presa na 6.x (motivo em §3)                                                                                                       | 6.0.3                                                              | `_standards/typescript.md`                         |
| Runtime                    | Node                                                                                                                                          | 24                                                                 | `_standards/tooling.md`                            |
| Monorepo                   | pnpm, um lockfile por pacote (`backend/`, `frontend/`), sem workspace nem `shared/` até a 6.2 (§1)                                            | 12.11.2                                                            | `_standards/architecture.md` §9                    |
| Web                        | TanStack Start + React + Tailwind CSS + shadcn no sabor Base UI, servido por Nitro                                                            | Start 1.169, React 19.3, Tailwind 4.3, Base UI 1.9, Nitro 3.0 beta | `_doc-lib/tanstack-start.md`, `_doc-lib/shadcn.md` |
| API                        | Fastify + `fastify-decorators` (DI por convenção de nome)                                                                                     | Fastify 5.12.7, decorators 3.16                                    | `_doc-lib/fastify.md`                              |
| Validação                  | Zod nos dois lados, o mesmo schema (`shared/`); `start/env.ts` e `frontend/src/env.ts` também; o OpenAPI sai de `z.toJSONSchema`            | 4.6                                                                | `_doc-lib/zod.md`                                  |
| Idiomas                    | Pendente (Fase 8 de `TASKS.md`): ainda sem biblioteca de i18n, a UI é só pt-BR e o Setting guarda `LOCALE` (`pt-br`, `en-us`) para formatação |                                                                    | `_standards/i18n.md`                               |
| Banco do sistema           | MongoDB pelo driver `mongodb`, sem ODM (decisão #6)                                                                                           | driver 7.7, servidor 8.2                                           | `_doc-lib/mongodb.md`                              |
| Banco das tabelas de dados | MongoDB **ou** PostgreSQL (`pg` via `@fastify/postgres`), escolha do Setup Wizard                                                             | `pg` 8.23, servidor 16                                             | §5.1                                               |
| Fila                       | BullMQ + Redis (ioredis), workers no mesmo processo da API                                                                                    | BullMQ 6.3, Redis 7                                                | `_doc-lib/bullmq.md`                               |
| Tempo real                 | Socket.IO                                                                                                                                     | 4.8                                                                |                                                    |
| Arquivos                   | Driver próprio: local (`node:fs`, pasta `_storage/`) ou S3 compatível (AWS SDK v3)                                                            | `@aws-sdk/client-s3` 3.1151                                        | §7                                                 |
| Execução de script         | `isolated-vm` (métodos `beforeSave`/`afterSave` da tabela)                                                                                    | 7.0                                                                |                                                    |
| Testes                     | Vitest (unit e e2e por ação); Playwright só em `frontend/e2e/`                                                                                | Vitest 5.0                                                         | `_standards/architecture.md` §8                    |
| Deploy                     | Docker: Coolify (`main` e `develop`) e imagens `:latest` no Docker Hub                                                                        |                                                                    | §9                                                 |

## 3. Estrutura de pastas

A árvore é a de `_standards/architecture.md`: §3 (backend, perfil Fastify em §3.3), §4 (frontend,
inclusive `src/extensions/` e `src/test/`) e §9 (`shared/`, inclusive `src/records/` e o `@tiptap/*` de
`rich-text-schema.ts`). O projeto não tem árvore própria (`_standards/documentation.md`, "Quem manda em
quê"): o que a régua cobre mora nela, e o que ainda foge dela está em `TASKS.md`, Fase 15, com a correção.

## 4. Módulos (features)

`backend/app/features/módulo/recurso/ação/` (`_standards/architecture.md` §3). O módulo é o
público que a rota atende, com o recurso inteiro num módulo só (critério na decisão #56); a leitura
que todo autenticado usa fica com o recurso e a guarda da rota separa quem chega (§8). Lógica
reusada entre módulos sobe para `features/_shared.tema.ts` (`row-list`, `row-edit`, `row-detail`,
`row-reorder`, `relationship-materialization`, `table-refusal`, `user-response`).

| Módulo           | Recursos                                                                                                                                                                                      | Ações principais                                                                                                                                                                                                                                                 | Público                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `authentication` | `sessions`                                                                                                                                                                                    | sign-in, sign-up, sign-out, refresh-token, accounts, switch-account, request-code, validate-code, reset-password                                                                                                                                                 | todos                                                                                                                                            |
| `account`        | `profile`, `notifications`                                                                                                                                                                    | perfil (show, update); notificações (listagem, unread-count, mark-as-read, mark-all-as-read, delete)                                                                                                                                                             | o próprio usuário                                                                                                                                |
| `public`         | `instance`, `settings`                                                                                                                                                                        | version, discovery (`/.well-known/lowcodejs.json`), welcome; configuração pública (show)                                                                                                                                                                         | anônimo                                                                                                                                          |
| `setup`          | `steps`                                                                                                                                                                                       | status e os passos do wizard (name, database, storage, upload, paging, logos, email, admin)                                                                                                                                                                      | instalador com `X-Setup-Secret`                                                                                                                  |
| `administrator`  | `users`, `user-groups`, `permissions`, `settings`, `audit-logs`, `error-logs`, `extensions`, `storages`, `storage-migrations`, `menus`, `workspaces`, `workspace-members`, `workspace-groups` | CRUD, lixeira, lote e export-csv de usuários, grupos e menus; lookup de usuário; configuração e testes de conexão; logs de auditoria e de erro; extensões; migração de storage; ambientes (create, update, set-default, export, import, ciclo de vida) e membros | `MANAGE_*` por área, MASTER e ADMINISTRATOR; leituras comuns (lista de menus, lookup, grupos, extensões ativas, ambientes) para todo autenticado |
| `workspace`      | `tables`, `table-imports`, `fields`, `field-groups`, `rows`, `row-groups`, `file-batches`, `relationships`, `files`, `chat-files`, `ai-accesses`, `pages`                                     | tabelas, campos e registros (CRUD, lixeira, lote, reorder, auto-save, import e export CSV, fórum, reação, avaliação); importação de planilha; relacionamentos; upload em partes; anexo do chat; acesso de IA e `POST /mcp`; página de menu por slug              | binding de ação na tabela, guarda de linha das extensões; leitura anônima onde a tabela é pública                                                |

`GET /health-check` mora em `features/health-check.controller.ts`.

A persistência mora em `app/repositories/<entidade>/`: contrato, implementação Mongo (sobre a
base privada `repositories/shared/mongo-documents.ts`), implementação em memória e o teste de contrato
`<e>.repository.e2e.spec.ts`; as extensões seguem o mesmo molde dentro da própria pasta. O mapa
global `STORES` e o `ModelStore` saíram (6.4). A regra de negócio desce para `app/domain/` entidade
por entidade (6.15 a 6.21); o piloto completo é `menu` (`domain/menu/menu.entity.ts`, fatos em
`menu.errors.ts`, tradução em `features/administrator/menus/_shared.menu-refusal.ts`, presenter em
`menus.presenter.ts`).

| Entidade       | Tabela/coleção                                               | Repository                                                     | Invariantes principais                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`         | `users`                                                      | `repositories/user/`                                           | conta protegida só muda com ator MASTER (`app/policies/user.policy.ts`)                                                                                                                                                        |
| `IUserGroup`   | `user-groups`, `permissions`                                 | `repositories/user-group/`                                     | decisão usa o fecho de grupos com `encompasses`, nunca o `role` do JWT                                                                                                                                                         |
| `Workspace`    | `workspaces`, `workspace-members`                            | `repositories/workspace/`                                      | cada ambiente tem o próprio database de dados                                                                                                                                                                                  |
| `Table`        | `tables`                                                     | `repositories/table/`                                          | slug único no plano; use-case que não age em tabela na lixeira reconfere `table.trashed`                                                                                                                                       |
| `Field`        | `fields`                                                     | `repositories/field/`                                          | mudança de tipo, `IS_UNIQUE`, INTEGER/DECIMAL e DATE conferida contra os registros antes de gravar (`services/field-data-check/`)                                                                                              |
| Relacionamento | `relationship-definitions`, `relationship-links`             | `RelationshipLinkStore` (fachada sobre Mongo ou pivô Postgres) | só N:N tem pivô; RESTRICT conta filhos fora da lixeira                                                                                                                                                                         |
| `Menu`         | `menus`                                                      | `MenuRepository` (`repositories/menu/`)                        | separador não é página inicial nem vira item com filho ativo; pai não é o próprio item nem descendente; volta da lixeira só sem slug vivo igual e com o pai vivo; exclusão só sem filho ativo; uma página inicial por ambiente |
| `Setting`      | `settings`                                                   | `repositories/setting/`                                        | todo prefixo `DATA_` é imutável; segredos cifrados em repouso (decisão #9)                                                                                                                                                     |
| Registro       | collection ou tabela com o slug da tabela, no banco de dados | `RowStore` aberto pelo `RowRepository`                         | lido e gravado só pelo `RowStore`, nunca `Database.dataDb().collection(slug)`                                                                                                                                                  |

### 4.1 Linguagem do domínio

| Termo no negócio           | Significado                                                                             | Nome no código                                                                    | Evitar                               |
| -------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------ |
| Instalação                 | a instância inteira do LowCodeJS, com o Setting de instância                            | plano `installation` (`workspace: null`)                                          | "tenant"                             |
| Ambiente                   | espaço isolado dentro da instalação, com membros e banco de dados próprios              | `Workspace`, plano `workspace`, header `x-workspace`                              | "organização"                        |
| Tabela                     | estrutura criada pelo usuário no low-code                                               | `Table`                                                                           | "coleção" para o conceito de negócio |
| Campo                      | coluna da tabela, com tipo (`TEXT_SHORT`, `DROPDOWN`, `RELATIONSHIP`, `FIELD_GROUP`...) | `Field`, `FIELD_TYPE`                                                             |                                      |
| Registro                   | linha de uma tabela de dados                                                            | row, `RowStore`                                                                   | "documento"                          |
| Grupo de campos            | subtabela embutida no registro                                                          | campo `FIELD_GROUP`, `table.groups`                                               | "subdocumento"                       |
| Visualização               | lista, galeria, documento, card, mosaico, kanban, fórum, calendário, gantt              | `TABLE_STYLE`                                                                     |                                      |
| Lixeira                    | exclusão reversível                                                                     | `trashed`, `trashedAt`; ações `send-to-trash`, `remove-from-trash`, `empty-trash` | "soft delete" na UI                  |
| Capacidade                 | permissão de área (`MANAGE_USERS`, `USE_CLONE_TABLE`...)                                | `AREA_CAPABILITY`                                                                 | "role"                               |
| Binding                    | permissão por ação numa tabela, dada a um grupo                                         | `services/permission/`                                                            |                                      |
| Banco das tabelas de dados | onde vivem os registros: Mongo ou Postgres                                              | `DATA_DRIVER`, `DATA_DRIVER`                                                      | "banco do sistema"                   |
| Extensão                   | plugin, módulo ou ferramenta carregado pelo manifest                                    | `extensions/pacote/tipo/id`                                                       | "addon"                              |
| Métodos da tabela          | código `beforeSave`/`afterSave` executado no `isolated-vm`                              | `table.methods`                                                                   | "trigger"                            |

### 4.2 Extensões

| Extensão                                               | O que faz                                                                            | Guarda                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `core/tools/clone-table`                               | clona tabela, com ou sem dados                                                       | `USE_CLONE_TABLE`                                           |
| `core/tools/tables-import-export`                      | exporta e importa tabela                                                             | `USE_TABLE_IMPORT_EXPORT`                                   |
| `core/tools/generate-test-data`                        | gera registros de teste (teto `GENERATE_TEST_DATA_MAX_BYTES`)                        | `USE_TEST_DATA_GENERATOR`                                   |
| `core/tools/installation-import`                       | importa de outra instalação Mongo pela fila `installation-import`                    | `USE_INSTALLATION_IMPORT`; suíte própria `pnpm test:import` |
| `core/tools/doc-transcription`                         | chama uma API externa de transcrição de documentos                                   | MASTER e ADMINISTRATOR (`RoleMiddleware`)                   |
| `core/tools/bpm-modeler`                               | editor BPMN que provisiona tabelas e grava código nos métodos da tabela              | `USE_BPM_MODELER`                                           |
| `core/plugins/row-access`                              | guarda de visibilidade por registro (deny vence, abstain permite: decisão #2 e 0008) | registrada no boot                                          |
| `core/plugins/copy-record-link`, `print-table`         | só UI                                                                                |                                                             |
| `core/modules/repository`                              | catálogo de apps de outra instalação e instalação de pacote                          | extensão ligada                                             |
| `core/modules/welcome`                                 | página inicial                                                                       |                                                             |
| `apps/modules/dashboard`                               | estatísticas                                                                         | MASTER e ADMINISTRATOR (`RoleMiddleware`)                   |
| `apps/modules/passwords`                               | cofre de senhas cifrado (`PASSWORDS_ENCRYPTION_KEY`)                                 | `USE_PASSWORD_VAULT`                                        |
| `apps/plugins/register-ip`                             | grava o IP como prova de origem                                                      | extensão ligada                                             |
| `forms/plugins/cascade-dropdown`, `conditional-fields` | regras de formulário; assinam `field.removed` e `table.removed`                      | extensão ligada                                             |

Estado ligado/desligado é por ambiente; rota de extensão desligada responde 404
(`ExtensionActiveMiddleware`). Extensão roda com privilégio total, sem sandbox.

**BPM Modeler** (`core/tools/bpm-modeler`, rotas em `/tools/bpm-modeler`): o processo fica na
coleção `bpm_processes`, com `elements[]` embutido, e o XML é interpretado só no servidor
(`bpmn-moddle`). Cada `userTask` vira tabela; `serviceTask`, `sendTask` e `businessRuleTask`
viram um bloco de código entre os marcadores `// @bpmn:id start` e `// @bpmn:id end` no
`beforeSave` ou `afterSave`. Re-mapear troca só o bloco, e edição manual fora dele sobrevive.
`apply` desfaz as tabelas criadas se uma linha posterior falha. DMN simples (hit policy
FIRST/UNIQUE, FEEL básico) compila para `if`; o resto vira `// TODO`. O schema do form-js vira os
campos da tabela nova. A sugestão por IA usa a fachada `services/llm-completion/`. A marca
d'água do bpmn.io fica, por exigência da licença.

## 5. Modelo de dados

Dois bancos. O **sistema** vive sempre no MongoDB (database `DB_DATABASE`); as **tabelas de
dados** vivem no database `DB_DATA_DATABASE` do Mongo ou no Postgres, conforme `DATA_DRIVER`.
Toda coleção do sistema é declarada com `defineModel` em `backend/app/models/` (ou no
`*.model.ts` da extensão). `_id` e refs são `ObjectId` no banco e `string` na fronteira; refs são
carregadas em lote (`loadRefs`), não por `$lookup`.

| Entidade                                          | Campos principais                                                                                                                                                   | Relações                    | Observação                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| User                                              | email, password (hidden), group, groups, status                                                                                                                     | UserGroup                   | códigos e tokens em `validation-tokens` (decisão #4)                                                        |
| UserGroup / Permission                            | slug, encompasses, capacidades                                                                                                                                      | UserGroup (hierarquia)      | grupos de sistema MASTER, ADMINISTRATOR, MANAGER, REGISTERED                                                |
| Workspace / WorkspaceMember                       | name, slug, logo; user, groups                                                                                                                                      | User, UserGroup             | database de dados próprio                                                                                   |
| Table                                             | slug, style, fields, groups, methods, logo, owner, trashed                                                                                                          | Field, User                 | `_schema` derivado dos campos                                                                               |
| Field                                             | slug, type, configuração por tipo, trashed                                                                                                                          | Table                       |                                                                                                             |
| RelationshipDefinition / RelationshipLink         | lados, cardinalidade, onDelete; pares de ids                                                                                                                        | Table                       | link no Mongo ou pivô no schema do ambiente (Postgres)                                                      |
| Setting                                           | branding, `LOCALE`, paginação, storage, SMTP, IA, repositório, `TEMPLATE` e ajustes (só na instalação, não herdados por ambiente), `DATA_DRIVER`, `SETUP_COMPLETED` |                             | um de instância e um por ambiente; segredos cifrados                                                        |
| Menu                                              | tipo, ordem, página, `isInitial`                                                                                                                                    | Table                       |                                                                                                             |
| UserMetadataGroup                                 | slug, name, order, active, fields (embutidos: slug, name, type, format, validations, permissions)                                                                   |                             | `user-metadata-groups`, sem escopo (decisão #64); o valor mora em `users.metadata.<grupo>.<campo>`          |
| Storage                                           | chave, tamanho, mime, origem                                                                                                                                        |                             | metadado em cache por processo (decisão #5)                                                                 |
| Notification, Reaction, Evaluation, Log, ErrorLog |                                                                                                                                                                     | User, registro              | `logs` é a trilha de auditoria                                                                              |
| Extension / ExtensionWorkspaceState               | manifest, estado por ambiente                                                                                                                                       | Workspace                   |                                                                                                             |
| AiAccess                                          | credencial MCP por tabela                                                                                                                                           | Table                       |                                                                                                             |
| RowFileBatch, TableImport                         | estado de job                                                                                                                                                       |                             | lidos pelo socket do job; o lote guarda a pasta (`categoryFieldId`, `categoryIds`) que todo registro recebe |
| RowFavorite                                       | user, table, row                                                                                                                                                    | User, Table, registro       | `row-favorites`, sem lixeira; a pasta virtual "Favoritos" do layout Documentos                              |
| RowFileVersion                                    | table, row, field, storage, author                                                                                                                                  | Table, Field, Storage, User | `row-file-versions`, sem lixeira; os arquivos que o campo FILE substituiu (layout Documentos)               |

Coleções de extensão: `bpm_processes`, `password_channels`, `password_entries`,
`cascade_dropdown_field_configs`, `conditional_fields_configs`, `doc_transcription_config`,
`import-connections`, `import-plans`, `import-jobs`, `chamados`.

O Mongoose saiu em 2026-09-11. Para quem lê código ou commit anterior: `select: false` virou
`hidden: true`; `timestamps` virou `stamp()`/`touch()`; populate em `pre(/^find/)` virou
`store.hydrate()`; `strict` é ligado por padrão; `CastError` virou 400 `INVALID_ID` na escrita;
`afterSave` do registro roda depois do commit; `__v` não é gravado. Diferenças aceitas: `minimize`
não reproduzido, cast booleano sem `'yes'/'no'`, `syncReverseFk` carimba `updatedAt` dos filhos.

### 5.1 Driver das tabelas de dados

Escolhido uma vez na etapa `database` do Setup Wizard, gravado em `DATA_DRIVER` no Setting de
instância e imutável (decisão #7). A etapa só oferece Postgres com `DATA_POSTGRES_URL` presente e
faz `ping` antes de gravar. Instalação anterior ao Postgres foi marcada `mongo` pela migration 60.
Não há migração de dados entre os dois.

| Peça                                                                                                                          | Onde                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Repository das linhas: abre o `RowStore` por tabela (cache por assinatura, `invalidate`) e o ciclo de vida da tabela no banco | `repositories/row/`                                                          |
| Driver Mongo                                                                                                                  | `repositories/shared/row-store-mongo.ts`                                       |
| Driver Postgres: mapa de colunas, tradutor de filtro para SQL, DDL, collection                                                | `repositories/shared/row-store-postgres.ts`, `repositories/postgres-*.base.ts` |
| `_schema` calculado dos campos                                                                                                | `TableSchemas` (`shared/src/records/table.ts`)                               |
| Scripts `beforeSave`/`afterSave` da escrita, passados a cada gravação                                                         | `ScriptExecutionContract.rowHooks`                                           |
| Drop, rename, pivô, índice e ping por driver                                                                                  | `services/table-lifecycle/`                                                  |
| Transação (`BEGIN`/`COMMIT` no Postgres, no-op no Mongo; client corrente em `AsyncLocalStorage`)                              | `services/data-transaction/`, `repositories/shared/data-transaction.ts`        |
| Sincronização de schema no boot do container                                                                                  | `database/postgres/sync-data-schema.ts`, `pnpm postgres:sync`                |

No Postgres cada ambiente tem um schema; a coluna tem o mesmo nome do path no Mongo, sempre entre
aspas; nome acima de 63 bytes é encurtado com hash (`pgName`). A primeira escrita concorrente
numa tabela nova é serializada por `pg_advisory_xact_lock`.

O que o Postgres não traduz responde com código estável (`repositories/shared/postgres.ts`) em vez de degradar
calado:

| Situação                                                                                                  | Mongo                     | Postgres                              |
| --------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------- |
| `$elemMatch`, `$all`, `$size`, `$type`, `$mod`, `$expr`, `$where`, `$text`, `$regex` com flag além de `i` | nativo                    | 501 `PG_UNSUPPORTED_OPERATOR`         |
| `$rename`, update em pipeline, `$push`/`$pull` em campo de grupo                                          | nativo                    | 501 `PG_UNSUPPORTED_OPERATOR`         |
| `sort`/`distinct` em path desconhecido ou de grupo                                                        | ordena por nada           | 501 `PG_UNSUPPORTED_PATH`             |
| Lote ordenado com falha no meio                                                                           | mantém o que já foi       | rollback de tudo                      |
| `modifiedCount`                                                                                           | só o que mudou            | igual a `matchedCount`                |
| RESTRICT de relacionamento com filho na lixeira                                                           | ignora o filho na lixeira | 409 `RELATIONSHIP_RESTRICT` (FK real) |
| Ordem de texto                                                                                            | binária                   | collation do banco                    |
| `updatedAt`                                                                                               | relógio da aplicação      | `now()` do banco                      |

A suíte e2e inteira roda nos dois bancos (`pnpm test:e2e` e `pnpm test:e2e:postgres`; matriz
`mongo`/`postgres` no CI). Spec verde num e vermelha no outro é lacuna do driver.

## 6. Fluxo de dados

Criar um registro numa tabela:

1. O navegador envia `POST /tables/{slug}/rows` com o cookie `accessToken` e o header
   `x-workspace`.
2. O hook `csrf-origin` exige `Origin` da allowlist; o escopo abre o plano do ambiente.
3. `AuthenticationMiddleware` valida o JWT; `TableAccessMiddleware` confere o binding de criação
   no fecho de grupos e popula `request.table`.
4. O controller valida o corpo com o validator da ação e passa `actorUserId`.
5. O use-case pede o `RowStore` ao `RowRepository`, que escolhe o driver por `DATA_DRIVER`.
6. `RowService.create` roda dentro de `DataTransaction`: `beforeSave` no `isolated-vm`,
   validação e insert; `afterSave` depois do commit.
7. O hook de auditoria grava em `logs`; quem assina o evento de domínio reage (notificação por
   Socket.IO, e-mail pela fila `email`).
8. O use-case devolve `right(row)` e o controller responde 201. Falha de negócio volta como
   `left(HTTPException)`.

No frontend o grupo `_private` usa `ssr: 'data-only'`: o loader roda no servidor contra
`SERVER_API_URL` e o componente renderiza no navegador contra `VITE_API_URL`.

## 7. Integrações externas

Branding, storage, SMTP, IA e repositório de apps vivem no Setting do ambiente, editado em
`/settings`, e são lidos do documento a cada uso; nada disso vai para `process.env`. Toda chamada
de saída configurável passa pela guarda `services/http-outbound/`, que recusa IP privado,
loopback e link-local, salvo o escape `*_ALLOW_PRIVATE_*` daquele destino.

| Serviço                                                               | Para quê                                        | Contrato no código                                                                   | Variáveis (`ENV.md`)                                                 |
| --------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| S3 compatível: AWS S3 ou Cloudflare R2 em produção, MinIO só em teste | arquivos; upload em partes com URL pré-assinada | `StorageContract` em `services/storage/storage.contract.ts` (`internal/s3-storage/`) | Setting; `STORAGE_URL_SIGNING_KEY`, `STORAGE_ALLOW_PRIVATE_ENDPOINT` |
| Disco local (`_storage/`)                                             | arquivos com o S3 desligado                     | mesmo contrato, `internal/local-storage/`                                            | volume do container                                                  |
| SMTP                                                                  | códigos de acesso, convites, notificações       | `MailContract` em `services/mail/mail.contract.ts`                                   | Setting; `EMAIL_WORKER_CONCURRENCY`                                  |
| LLM (OpenAI compatível ou Claude)                                     | chat e sugestão do BPM                          | `LlmCompletionContract` em `services/llm-completion/`                                | Setting; `LLM_ALLOW_PRIVATE_BASE_URL`                                |
| Servidor MCP (imagem `lowcodejs-mcp`)                                 | ferramentas do chat sobre a API                 | `McpTransportContract` em `services/mcp-transport/`                                  | `MCP_SERVER_URL`                                                     |
| Redis                                                                 | BullMQ e rate limit                             | `services/redis/`                                                                    | `REDIS_URL`                                                          |
| Instalação que publica o catálogo                                     | repositório de apps                             | `core/modules/repository`                                                            | Setting (default `https://api.net.lowcodejs.org`)                    |
| API de transcrição                                                    | `core/tools/doc-transcription`                  | config da ferramenta (`doc_transcription_config`)                                    | `TRANSCRIPTION_ALLOW_PRIVATE_URL`                                    |
| Mongo de outra instalação                                             | `core/tools/installation-import`                | conexões em `import-connections`                                                     | `IMPORT_ALLOW_PRIVATE_SOURCE`                                        |
| Google Drive (REST) e Google Picker (no navegador) | linhas a partir de arquivos do Drive, criar Docs/Sheets/Slides | `GoogleDriveContract` em `services/google-drive/` (`google-drive-row/` monta a linha pelo mapeamento da tabela) |

Filas BullMQ, todas consumidas no processo da API (`bin/server.ts`), com o plano de escopo no
payload: `email`, `csv-import`, `table-file-import`, `row-file-batch`, `storage-migration`,
`storage-optimization`, `installation-import`. Falha de job é `JobFailure` com `code`, publicada no
room do job por Socket.IO. O worker é só o encanamento da fila (escopo, room, evento); o job que
orquestra tabela, campo e coleção é um use-case sem rota (`table-imports/run`), entregue ao worker
pelo `bin/server.ts`, porque service não importa feature.

## 8. Autenticação e autorização

- **Entrada:** e-mail e senha em `POST /authentication/sign-in`. JWT RS256 assinado com
  `JWT_PRIVATE_KEY`, em cookies httpOnly `accessToken` (15 min) e `refreshToken` (7d). O `sameSite`
  vira `none` quando app e API estão em origens diferentes, e por isso o CSRF é barrado pelo
  `Origin` da allowlist em toda escrita. Recuperação de senha por código enviado por e-mail.
- **Setup Wizard:** antes da conta MASTER existir, as rotas `setup/step/*` exigem o header
  `X-Setup-Secret` com `SETUP_BOOTSTRAP_SECRET`; concluído o setup, respondem 404.
- **Perfis:** grupos custom com hierarquia `encompasses`. MASTER, ADMINISTRATOR, MANAGER e
  REGISTERED ficam como grupos de sistema e no JWT por compatibilidade.
- **Quem pode o quê:** capacidade de área (`PermissionMiddleware`, 14 capacidades), binding por
  ação na tabela (`TableAccessMiddleware`), `RoleMiddleware` para autoridade de instância, regra
  por registro na policy (`app/policies/user.policy.ts`) e guarda de linha das extensões. Toda
  decisão usa o fecho de grupos resolvido no servidor, nunca o `role` do JWT. Mudança na cadeia é
  conferida por `pnpm authz:check`.
- **Acesso por IA:** credencial própria por tabela (`ai-access`), aceita só em `POST /mcp`.

Ameaças e abusos priorizados: `docs/SECURITY.md`.

## 9. Ambientes

| Ambiente        | URL                                                    | Onde roda                                                                                                                                                    | Banco                                                                                                                     | Deploy                                 |
| --------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Desenvolvimento | app http://localhost:5173, API http://localhost:3000   | máquina local: `pnpm dev` nos dois pacotes, com a infra de `backend/docker-compose.yml`                                                                      | containers `mongo:8.2`, `redis:7-alpine`, `postgres:16-alpine` e o storage S3 de teste compilado (`backend/infra/minio/`) | manual                                 |
| Teste           | sem URL                                                | CI (`main-check-backend.yml`, `main-check-frontend.yml`) e máquina local                                                                                     | serviços do job nas portas de `backend/docker-compose.yml`; profile `import` para a suíte de importação                   | todo push e PR para `main` e `develop` |
| Homologação     | Não registrado no repositório: pergunta aberta ao dono | Coolify, branch `develop` (build do repositório pelos `Dockerfile-production`, _Base Directory_ `/`; `main-deploy-coolify.yml` pronto e desligado, ver §9.1) | Não registrado no repositório                                                                                             | push em `develop`                      |
| Produção        | Não registrado no repositório: pergunta aberta ao dono | Coolify, branch `main` (build do repositório pelos `Dockerfile-production`, _Base Directory_ `/`; `main-deploy-coolify.yml` pronto e desligado, ver §9.1)    | Não registrado no repositório                                                                                             | push em `main`                         |
| Self-host       | a do operador                                          | `docker-compose.oficial.yml` com as imagens do Docker Hub                                                                                                    | containers do compose                                                                                                     | `docker compose pull` e `up -d`        |

O PR para `main` e `develop` roda o `ci.yml`; o push roda o `main.yml`, que passa pelos mesmos
portões (`main-check-*.yml`) e publica `marcosjhollyfer/lowcodejs-api` e
`marcosjhollyfer/lowcodejs-app` com as tags `:latest` e `:sha` (amd64 e arm64), tanto de `main`
quanto de `develop`. A imagem da API leva `GIT_COMMIT` e `BUILD_TIME` para `GET /version`; a do
app, `/revision.txt` com o SHA, carimbado antes do build.

O deploy pelo CI (`DECISIONS.md` #17) está escrito em `main-deploy-coolify.yml`: fixa a tag das duas
imagens no SHA pela API do Coolify, dispara `POST /api/v1/deploy` exigindo um `deployment_uuid` por
recurso e termina num smoke test (API com `200` em `/health-check` e o SHA em `/version`, app com o
SHA no corpo de `/revision.txt`, teto de dois minutos). Rollback é o mesmo workflow por
`workflow_dispatch` com o SHA anterior. Fica desligado (`COOLIFY_DEPLOY_ENABLED`) até o dono ligar.
A URL da API entra no bundle no build (`VITE_API_URL`, obrigatória, `_standards/frontend.md` §3.3):
o CI passa a `API_URL` do GitHub Environment como build arg da imagem do app, e o Coolify que constrói
do repositório passa o mesmo build arg (configuração no `README.md`, "Deploy no Coolify").

As duas imagens se constroem da raiz do workspace (`_standards/tooling.md` §8.2), com o contexto
filtrado pelo `.dockerignore` da raiz:

- **API** (`backend/Dockerfile-production`): o estágio de build, na plataforma do runner, instala
  `pnpm --filter "{./backend}..." install --frozen-lockfile` e compila em ordem topológica (o
  `shared/` para `dist/`, depois o `tsup` da API). O estágio `deps`, na plataforma alvo e com o
  toolchain para o `isolated-vm` e o `sharp`, roda `pnpm --filter ./backend --prod deploy /out`: um
  `node_modules` isolado só com as `dependencies` da API e o `dist/` do `shared/`. A imagem final leva
  o `build/` (com `package.json` e `scripts/**/*.sh`) e esse `node_modules`, como `node` (uid 1000), sem
  `ENTRYPOINT` próprio; `sh scripts/migrate.sh` roda as migrations compiladas contra ele.
- **App** (`frontend/Dockerfile-production`): a imagem leva o `.output` do Nitro e o `node_modules`
  do `pnpm --filter ./frontend --prod deploy /out` (estágio `deps`, na plataforma alvo, com o `dist/`
  do `shared/`). O `.output` vem do estágio `output`, que tem dois caminhos no mesmo Dockerfile: no
  CI, o `main-build-frontend.yml` compila com a `VITE_API_URL` do environment e o `revision.txt`
  carimbado, sobe o artifact `frontend-output`, e o `main-docker-frontend.yml` o passa como
  `build-contexts: output=./frontend-output`, que substitui o estágio e pula o build do app na
  imagem; sem esse contexto (self-host pelo `docker-compose.oficial.yml`, Coolify do Git), o estágio
  `build` instala `"{./frontend}..."`, carimba `public/revision.txt` pelo build arg `GIT_COMMIT` e
  compila ali. `nitro` e `@tanstack/react-start` (os plugins do build) ficam em `devDependencies`,
  fora do `--prod deploy`.

Health check: `GET /health-check` na API e no app (`_standards/architecture.md` §7). O da API
inclui o ping do Postgres quando `DATA_DRIVER=postgres`.

### 9.1 O que a plataforma faz e o repositório não

| O quê                                                                                                                                                                                                                    | Onde se configura                                                       | Por quê                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build arg `VITE_API_URL` no serviço do app (build no Coolify); variável `API_URL` do GitHub Environment (imagem do CI)                                                                                                   | painel do Coolify; GitHub Actions                                       | entra no bundle no build; sem ela o build reprova (`_standards/frontend.md` §3.3). Uma imagem por instalação                                                                                                               |
| `SERVER_URL` e `SERVER_API_URL` em runtime no app                                                                                                                                                                        | painel do Coolify                                                       | sitemap, robots e og:url; o SSR alcança a API pelo endereço interno                                                                                                                                                        |
| `SETUP_BOOTSTRAP_SECRET` fixo na API                                                                                                                                                                                     | painel do Coolify ou `.env`                                             | em produção o boot para sem ele; sorteado, cada réplica teria o seu                                                                                                                                                        |
| `TRUSTED_PROXIES` com os IPs e CIDRs do proxy da frente                                                                                                                                                                  | painel do Coolify                                                       | sem ele todo `request.ip` é o do proxy e o rate limit trata o mundo como um cliente só                                                                                                                                     |
| `COOKIE_DOMAIN` e `CORS_ORIGINS` coerentes com os domínios do app e da API                                                                                                                                               | painel                                                                  | cookie de sessão e allowlist de CORS e CSRF                                                                                                                                                                                |
| Volume persistente em `/app/_storage`                                                                                                                                                                                    | painel ou compose                                                       | o driver local grava ali; sem volume, os arquivos somem no redeploy                                                                                                                                                        |
| Credencial do bucket com permissão de `PutBucketCors`, ou CORS com `ExposeHeaders: ETag` aplicado à mão                                                                                                                  | provedor do storage                                                     | a API aplica o CORS no primeiro upload; sem `ETag` exposto o upload em partes não fecha                                                                                                                                    |
| Serviço Postgres e `DATA_POSTGRES_URL` antes do primeiro Setup Wizard                                                                                                                                                    | painel ou compose `--profile data-postgres`                             | a escolha do banco é única; sem a URL o wizard só oferece Mongo                                                                                                                                                            |
| Cron diário `node commands/storages-prune.command.js` no container da API (primeiro com `--dry-run`)                                                                                                                     | agendador do Coolify ou cron do host no self-host                       | aborta no bucket o multipart de upload abandonado (`PENDING` com mais de 24 h, `--older-than-hours=N` muda) e apaga o registro; sem ele o multipart aberto segue cobrado. Sai com código 1 quando o destino recusa o abort |
| Container MCP (`lowcodejs-mcp`) e `MCP_SERVER_URL`                                                                                                                                                                       | painel ou compose `--profile ai`                                        | sem ele o chat fica sem ferramentas                                                                                                                                                                                        |
| `isolated-vm` carregando no container                                                                                                                                                                                    | imagem `node:24-alpine`                                                 | os métodos da tabela dependem dele; a conferência no Coolify segue pendente                                                                                                                                                |
| Secrets `DOCKERHUB_USERNAME` e `DOCKERHUB_TOKEN`                                                                                                                                                                         | GitHub Actions                                                          | publicação das imagens; os testes do CI geram chave JWT e `COOKIE_SECRET` próprios a cada execução                                                                                                                         |
| Environments `producao` e `homologacao`: secret `COOLIFY_TOKEN`; variáveis `COOLIFY_URL`, `COOLIFY_API_UUID`, `COOLIFY_APP_UUID`, `API_URL`, `APP_URL`; variável de repositório `COOLIFY_DEPLOY_ENABLED=true` para ligar | GitHub Actions                                                          | `main-deploy-coolify.yml`                                                                                                                                                                                                  |
| Build do repositório: _Base Directory_ `/`, _Dockerfile Location_ `/backend/Dockerfile-production` e `/frontend/Dockerfile-production`, _Watch Paths_ do app com `shared/**`, `pnpm-lock.yaml` e `pnpm-workspace.yaml`   | painel do Coolify                                                       | o Coolify usa a _Base Directory_ como contexto; com `/backend` o `COPY shared/` falha. Mudança no `shared/` redeploya os dois apps, mudança só no frontend não redeploya a API                                             |
| *Post-deployment command* `sh scripts/migrate.sh` no recurso da API (o *Pre-deployment* vazio)                                                                                                                                                         | painel do Coolify; no self-host, o serviço `migrate` do compose oficial | sem ele a versão nova sobe sem as migrations dela                                                                                                                                                                          |
| Recursos da API e do app do tipo "Docker Image" (`marcosjhollyfer/lowcodejs-api` e `-app`), sem build                                                                                                                    | painel do Coolify                                                       | o CI fixa a tag no SHA e dispara o deploy; a imagem do app já sai com a `API_URL` do environment no bundle                                                                                                                 |

Migrations, seeders e o schema Postgres das tabelas de dados rodam em `backend/scripts/migrate.sh`,
o *Post-deployment command* do Coolify ou o serviço `migrate` do compose (decisões #38 e #74,
`_standards/tooling.md` §8.2); a imagem da API só sobe o
servidor, como `node` (uid 1000). O entrypoint (`backend/scripts/docker-entrypoint.sh`, decisão #73)
começa como root só para dar o volume de `_storage/` a `node` e desce com `su-exec`: volume de
versão antiga (1001) se acerta sozinho no boot.

#### Portas públicas

`_standards/tooling.md` §8.3: banco e Redis ficam só na rede interna, e cada porta publicada tem motivo.

| Porta                                               | Serviço | Por que é pública                                                                                  |
| --------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `APP_SERVER_PORT` (3000)                            | `api`   | o navegador e as integrações falam com a API; atrás do proxy da frente (Coolify, Traefik ou Nginx) |
| `APP_CLIENT_PORT` (5173 no host, 3000 no container) | `app`   | o navegador abre o app (SSR); atrás do mesmo proxy                                                 |

Nenhuma outra: Mongo, Postgres e Redis (com senha no `REDIS_URL`) não têm `ports:` no
`docker-compose.oficial.yml`, só a rede `lowcodejs-network`. No Coolify, os recursos de banco e de Redis
não ganham domínio nem porta pública. O `backend/docker-compose.yml` (só dev e teste) publica as portas
próprias do projeto apenas em `127.0.0.1`.

### 9.2 Atualizar uma instalação existente

Roteiro para levar ao ar, sem perder dado, uma instalação anterior às entradas "QUEBRA:" de
`docs/CHANGELOG.md` ([Não lançado]). Siga na ordem: cada passo termina numa conferência, e o
seguinte só começa com ela verde. As variáveis estão uma a uma em `docs/ENV.md` §4.2.

No self-host, os comandos rodam na raiz do checkout do repositório, onde ficam o `.env` e o
`docker-compose.oficial.yml` (o app agora é construído ali). Para encurtar:

```sh
alias dc='docker compose -f docker-compose.oficial.yml'
```

No Coolify, cada passo diz o equivalente no painel. A API fica fora do ar do passo 1 ao 7, e o
passo 2 derruba as sessões abertas: escolha uma janela de manutenção. Mesmo que um dia as chaves JWT
sejam mantidas, a versão nova só aceita token com `iss` e `aud` (`lowcodejs-api` e `lowcodejs-app`):
toda sessão emitida antes dela cai, e quem estava logado entra de novo. Sem passo extra; o sinal de que
foi isso é um 401 único, seguido do login, logo depois do passo 8.

**1. Backup.** Baixe a versão nova (`git pull` ou o checkout da tag; nada no ar muda) e guarde uma
cópia do `.env`, com a API ainda de pé, porque o script tira o `_storage/` de dentro dela:

```sh
cp -p .env .env.antes-da-atualizacao
MONGO_CONTAINER=lowcodejs-mongo API_CONTAINER=lowcodejs-api POSTGRES_CONTAINER=lowcodejs-postgres \
  BACKUP_DIR=/caminho/dos/backups ./backend/scripts/backup.sh
docker stop lowcodejs-app lowcodejs-api
```

O `docker stop` evita o `dc`, que só interpola depois do passo 2. No Coolify, com a API parada:
`mongodump --uri "<DATABASE_URL atual>" --archive=antes.gz --gzip`, mais uma cópia do volume de
`/app/_storage` (`docker run --rm -v <volume>:/data -v "$PWD":/out alpine tar czf /out/storage.tgz -C /data .`).

Confira: o script termina em `==> pronto` com uma linha `ok` para cada arquivo
(`lowcodejs-mongo-*`, `lowcodejs-data-*`, `lowcodejs-storage-*` e, com Postgres,
`lowcodejs-postgres-*`); `CORROMPIDO` para tudo. No Coolify, `gzip -t antes.gz storage.tgz`.

**2. Variáveis.** O conversor lê as variáveis antigas de um ambiente e devolve as novas, em
`CHAVE=valor`, na ordem de `docs/ENV.md` §1:

```sh
pnpm env:migrate .env.antes-da-atualizacao > .env.novo   # ou: pnpm env:migrate > .env.novo, cola, Ctrl-D
```

Ele renomeia `TRUST_PROXY` e `ALLOWED_ORIGINS`, tira `API_BASE_URL`, `VITE_API_BASE_URL` e
`SCHEDULER_ENABLED`, põe `NODE_ENV=production`, preenche `VITE_API_URL` com a URL pública da API,
gera `PASSWORDS_ENCRYPTION_KEY` (com a `_PREVIOUS` quando a cifragem caía no `COOKIE_SECRET`),
`STORAGE_URL_SIGNING_KEY`, `SETUP_BOOTSTRAP_SECRET` e `REDIS_PASSWORD`, põe a senha no `REDIS_URL`
e `replicaSet=rs0` no `DATABASE_URL`. Mantém `JWT_*` e `COOKIE_SECRET` válidos. Só ficam as chaves
que `backend/start/env.ts` e `frontend/src/env.ts` leem, mais as do `docker-compose.oficial.yml`
(`DB_*`, `DATA_POSTGRES_*`, portas, `REDIS_PASSWORD`, `COMPOSE_PROFILES`, `IMAGE_TAG`) e o build arg
`VITE_API_URL`; o resto sai, com uma linha `removida:` no relatório. Abaixo do `.env` novo ele
imprime esse relatório: cada linha `REVISAR:` pede você (proxy por contagem de saltos, curinga de
CORS com porta, `CSP_STORAGE_ORIGINS` com storage S3/R2). As chaves geradas mudam a cada execução: rode uma vez por ambiente e guarde a saída. Confira
o `.env.novo`, resolva os `REVISAR:` e troque: `mv .env.novo .env`.

No self-host, `DATABASE_URL` e `REDIS_URL` do `.env` não importam: o compose monta as dele. No
Coolify, cole as variáveis antigas do recurso da API e do app no conversor com `--split`
(`pnpm env:migrate antigo.env --split cliente`): ele escreve `cliente.backend.env` (recurso da
API) e `cliente.frontend.env` (recurso do app; `VITE_API_URL` marcada como Build Variable) e
deixa de fora o que só o compose lê (`DB_USERNAME`, `DB_PASSWORD`, `REDIS_PASSWORD`,
`DATA_POSTGRES_*`, portas). A senha do Redis já vai dentro do `REDIS_URL` e é a mesma do
`requirepass` do recurso do Redis.

Confira:

```sh
grep -cE '^(PASSWORDS_ENCRYPTION_KEY|STORAGE_URL_SIGNING_KEY|REDIS_PASSWORD|DB_PASSWORD|SETUP_BOOTSTRAP_SECRET)=.' .env   # 5
grep -E '^(NODE_ENV|API_BASE_URL|VITE_API_BASE_URL|SCHEDULER_ENABLED)=' .env   # só NODE_ENV=production, ou nada
dc config --quiet && echo ok   # o compose interpola: DB_PASSWORD e REDIS_PASSWORD presentes
```

A API confere o resto no boot (passo 10) e para listando tudo o que falta.

**3. Mongo em replica set de um nó (opcional).** A API não abre transação no Mongo
(`docs/DECISIONS.md` #69), então o standalone basta; o replica set de um nó só vale se você já o tem. É o mesmo banco: os dados ficam no mesmo volume, nenhum dump ou restore entra
aqui, e não há servidor a mais; muda só o modo como o `mongod` sobe. No self-host:

```sh
dc up -d mongo
docker inspect --format '{{.State.Health.Status}}' lowcodejs-mongo   # healthy
```

O container volta sobre o mesmo volume com `--replSet rs0 --keyFile`, e o healthcheck roda o
`rs.initiate()` sozinho, uma vez; `healthy` só aparece com o nó como primário (até uns dois
minutos). Mongo fora do compose (Coolify, servidor próprio): `docs/ENV.md` §4.1, passos 3 a 6,
e a `DATABASE_URL` nova no recurso da API. Confira ali com `rs.status()` e
`db.hello().isWritablePrimary` (`true`).

**4. Dono do `_storage/`.** A imagem da API roda como `node` (uid 1000, antes 1001). Não há passo
manual: o entrypoint da imagem dá o volume a `node` a cada subida (decisão #73), no compose e no
Coolify. Baixe a imagem nova:

```sh
dc pull --ignore-buildable   # API nova para o migrate e a api; o app é construído no passo 6
```

Para conferir depois de subir: `dc exec api stat -c '%u:%g' /app/_storage` (`1000:1000`).

**5. Redis com senha.** No self-host:

```sh
dc up -d redis
docker exec lowcodejs-redis redis-cli ping                        # PONG (a senha vem de REDISCLI_AUTH)
docker exec lowcodejs-redis env -u REDISCLI_AUTH redis-cli ping   # NOAUTH Authentication required.
```

O Redis reinicia com `--requirepass` sobre o mesmo volume. Redis próprio: `requirepass` nele, a
senha no `REDIS_URL` da API, e `redis-cli -u "<REDIS_URL>" ping` responde `PONG`.

Toda chave e toda fila passam a ter o namespace `lowcodejs:<NODE_ENV>:` (as filas do BullMQ, `lowcodejs:<NODE_ENV>:bull`).
A versão nova não lê as chaves antigas: as sessões e os códigos de recuperação pendentes somem (a pessoa
entra de novo) e o job que ainda esperava na fila `bull:*` não é processado. Com a API parada desde o passo 1
não há job em curso; se a fila tinha e-mail pendente, peça de novo (o código de recuperação, por exemplo).
As chaves velhas (`bull:*`, `ratelimit:*`, `session:*`) ficam órfãs no Redis e podem ser apagadas depois
(`redis-cli --scan --pattern 'bull:*'`).

**6. Build do app com a URL da API.** A URL entra no bundle no build (`VITE_API_URL`); sem ela o
build reprova.

- Self-host: `dc build app` (o compose passa o `APP_SERVER_URL` do `.env`; refaça sempre que ele
  mudar). Confira que a URL está no bundle:
  `docker run --rm --entrypoint grep lowcodejs-app:local -rqF "<APP_SERVER_URL>" .output && echo ok`.
- Coolify com build do repositório: no app, troque o build arg `VITE_API_BASE_URL` por
  `VITE_API_URL` e apague a ENV `API_BASE_URL`. Os `Dockerfile-coolify` saíram: nos dois
  recursos, _Base Directory_ `/` e _Dockerfile Location_ `/backend/Dockerfile-production` ou
  `/frontend/Dockerfile-production` (`README.md`, "Deploy no Coolify"). Confira: o build termina
  sem erro.
- Imagem do CI: variável `API_URL` em cada GitHub Environment (`producao`, `homologacao`).
  Confira: o `main-build-frontend.yml` passa; sem ela, para com "defina a variavel API_URL".

**7. Migrations antes de subir.** Não rodam mais no boot da API.

```sh
dc run --rm migrate; echo "saída: $?"   # saída: 0
```

No Coolify, o *Post-deployment command* `sh scripts/migrate.sh` no recurso da API (§9.1); o resumo
sai no log do deploy. Confira a linha `✓ Migrations concluídas` e o resumo de cada uma:

| Migration                                                          | Resumo esperado                                                                                                        | O que fazer                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 79 `USE_INSTALLATION_IMPORT so para MASTER e ADMINISTRATOR`        | `<n> grupo(s) perderam a importação da instalação`                                                                     | anote os grupos; o passo 8 devolve a quem precisa                                                                                                                                                                                                                                                                                                                                                   |
| 80 `Ambiente padrão: conexões de importação`                       | `<n> conexão(ões) de importação carimbada(s) com o ambiente padrão`                                                    | quem importava de outro ambiente cadastra a conexão de novo nele                                                                                                                                                                                                                                                                                                                                    |
| 81 `Recifra os segredos em repouso com a PASSWORDS_ENCRYPTION_KEY` | `<n> recifrado(s), <n> ja na chave atual, 0 ilegivel(is)`                                                              | com `0 ilegivel(is)`, tire `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` (passo 8). Com ilegível, a migration lista `<coleção> <id>.<campo>: ilegivel`, fica pendente e pede a chave antiga: corrija a `_PREVIOUS` e rode o `migrate` de novo                                                                                                                                                                 |
| 82 `Idioma da conta (users.locale)`                                | `<n> conta(s) com idioma pt-BR`                                                                                        | nada                                                                                                                                                                                                                                                                                                                                                                                                |
| 83 `CPF, CNPJ e telefone gravados so com digitos`                  | `<n> row(s) sem a mascara`                                                                                             | com `<n> tabela(s) com erro (ver acima)`, a linha `tabela "<slug>": <erro>` diz qual; ela fica pendente e roda de novo no próximo `migrate`                                                                                                                                                                                                                                                         |
| 84 `Password vault extension id (senhas -> passwords)`             | `<n> extension(s), <n> menu(s) moved to "passwords"`                                                                   | nada; `0 extension(s)` é a instalação sem o cofre. Se a API nova já subiu antes do `migrate`, a linha `extensions: dropped the fresh "passwords" created by boot` diz que o documento criado no boot saiu e o antigo (com as decisões por ambiente) ficou                                                                                                                                           |
| 85 `Schema da FK de relacionamento refeito (1:N e 1:1)`            | `<n> tabela(s) refeita(s), <n> row(s) com a FK fora da lista`                                                          | nada: a tabela com relacionamento 1:N criado antes desta versão volta a mostrar o lado espelho no Postgres. No Postgres a contagem de row fica em 0 (a conversão da coluna já tira a lista). Com `<n> tabela(s) com erro (ver acima)`, a linha `tabela "<slug>": <erro>` diz qual; ela fica pendente e roda de novo no próximo `migrate`                                                            |
| 86 `Slots das extensoes devolvidos a partir do manifesto`          | `<n> extensao(oes) com os slots do manifesto`                                                                          | nada: a extensão de plugin volta a aparecer no lugar da tela que o manifesto declara (a 05 tinha zerado os `slots`). `0` é a instalação cujo boot já refez os `slots` das extensões presentes no disco                                                                                                                                                                                              |
| 87 `Slug amigavel das rows pelo campo de slug (correcao da 72)`    | `<n> row(s) com slug preenchido`                                                                                       | nada: o link amigável do registro (`/tables/:slug/<row-slug>`) passa a abrir para as rows que a 72 deixou sem slug. Com `<n> tabela(s) com erro (ver acima)`, a linha `tabela "<slug>": <erro>` diz qual; ela fica pendente e roda de novo no próximo `migrate`                                                                                                                                     |
| 88 `Row-access: niveis de visibilidade padrao em ingles`           | `<n> settings, <n> campo(s), <n> row(s) com os niveis em ingles`                                                       | nada na tela: os níveis `INTERNO`, `RESTRITO` e `SIGILOSO` viram `INTERNAL`, `RESTRICTED` e `CONFIDENTIAL` nas settings, nas opções do campo de visibilidade e nas rows. Script ou integração que grava a visibilidade pela API troca o valor. Com `<n> tabela(s) com erro (ver acima)`, ela fica pendente e roda de novo no próximo `migrate`                                                      |
| 89 `Texto rico legado (Markdown e HTML) para o JSON do Tiptap`     | `<n> row(s), <n> campo(s), <n> tabela(s), <n> menu(s) em JSON do Tiptap`                                               | nada na tela: o texto rico antigo (rows, conteúdo do campo estático, descrição da tabela, página de menu) passa ao formato que o editor grava, e aparece igual. Integração que lê esses campos pela API recebe o JSON no lugar do Markdown. Com `<n> tabela(s) com erro (ver acima)`, ela fica pendente e roda de novo no próximo `migrate`; voltar ao texto antigo é restaurar o backup do passo 1 |
| 90 `Permissões de CSV por tabela`                                  | `<n> binding(s) copiado(s), <n> grupo(s) com a capacidade nova`                                                        | nada: "Baixar CSV" copia a configuração de "Ver registros" e "Enviar CSV" a de "Criar registro", na tabela e nos grupos, e ninguém perde o CSV. Ajuste por grupo em Grupos ou nas permissões da tabela. Com `permissão de origem ainda não semeada` (instalação nova), ela fica pendente e roda de novo depois do seed                                                                              |
| 91 `Slug único de menus e grupos de usuário`                       | `<n> slug(s) repetido(s), nada apagado e nenhum índice criado` ou `índice único de slug criado em menus e user-groups` | com repetido, a lista acima traz coleção, slug e ids: renomeie ou apague o item a mais (a migration nunca apaga) e ela roda de novo no próximo deploy; limpo, cria o índice único parcial `{ambiente, slug}` que fecha a corrida de dois cadastros iguais                                                                                                                                           |

Migration já aplicada aparece como pulada. Não use `--force` para devolver permissão: ele não
reexecuta mais as concessões (gerenciar ambiente, capacidades por ferramenta, cofre de senhas,
modelador BPM). Voltar à versão anterior depois deste passo é restaurar o backup do passo 1, não
só trocar a imagem: a 81 recifra os segredos com a chave nova, a 83 reescreve CPF, CNPJ e
telefone, a 84 renomeia o cofre de senhas, que a imagem antiga não acha mais, e a 89 não guarda
o texto rico antigo.

**8. Subir e ajustar.**

```sh
dc up -d   # o migrate roda de novo, só com puladas, e a api sobe depois dele
```

- `PASSWORDS_ENCRYPTION_KEY_PREVIOUS`: com a 81 em `0 ilegivel(is)`, apague a linha e recrie a
  API (`dc up -d api`; no Coolify, apague a ENV e redeploye).
- Catálogo de apps: só na instalação central que o serve, o MASTER, no ambiente padrão, envia
  `PUT /setting` com `{"REPOSITORY_CATALOG_PUBLISHED": true}`. Confira:
  `curl -s -o /dev/null -w '%{http_code}' <APP_SERVER_URL>/e/core/repository/catalog` dá `200`
  na central e `404` nas outras.
- Apps do catálogo com id em inglês: na central, o `--only` do
  `backend/scripts/seed-repository-apps.mjs` passa a receber o id novo (`room-booking`, não
  `reserva-de-salas`; a lista é o nome dos arquivos de `backend/scripts/repository-apps/`).
  Publicar de novo cria linhas novas em `Apps` com o pacote `<id-novo>.json`; as antigas ficam
  até o MASTER arquivá-las.
- Importação da instalação: grupo que precisa mesmo de `USE_INSTALLATION_IMPORT` recebe de novo
  pela tela de grupos.
- Idioma: toda conta ficou em português; quem quer outro troca por `PUT /profile` com `locale`
  (`es` ou `en`), porque a tela de perfil ainda não tem o seletor. Os e-mails seguem o idioma da
  conta; job de e-mail que já estava na fila sai em português.
- Acesso por linha: `dc logs api | grep row-access-guard` lista cada tabela com regras e a
  extensão desvinculada (escopo "nenhuma tabela"), agora fechada para quem não é administrador;
  vincule a tabela de novo na tela da extensão ou apague as regras.
- Ícone de menu de outro host: suba a imagem de novo pelo formulário do menu.
- CORS e CSP: origem com porta por extenso em `CORS_ORIGINS`; tela que parar pela CSP pede
  `CSP_ENFORCE=false` no app enquanto o problema é corrigido.
- Cron do backup: o caminho passou a `./backend/scripts/backup.sh`, com os nomes de container do
  passo 1.
- Volume que sobrou: `docker volume rm lowcodejs_lowcodejs-app-public`.
- Healthcheck no painel (Coolify): as imagens não têm mais `curl`; troque por
  `wget -q -O /dev/null http://127.0.0.1:3000/health-check`.
- Redis: as chaves antigas sem prefixo (`bull:*`, `ratelimit:*`, `session:*`) ficaram órfãs; apague
  com `redis-cli --scan --pattern 'bull:*' | xargs -r redis-cli del` (repita para os outros prefixos).
- Quem roda `pnpm scope:check`: documento sem ambiente nas coleções de ambiente agora reprova;
  carimbe os listados com o ambiente certo.

**9. Integrações externas.** Avise quem consome a API fora do app; o detalhe e as tabelas
completas estão nas entradas "QUEBRA:" de `docs/CHANGELOG.md`.

| Mudança                                                                                                                                                                                                                                                    | O que a integração faz                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Rotas de lixeira: `trash` → `archive`, `restore` → `unarchive`, `bulk-trash`/`bulk-restore` → `bulk-archive`/`bulk-unarchive`, `empty-trash` → `purge`; ambiente arquiva por `PATCH /workspaces/:_id/archive` e apaga de vez por `DELETE /workspaces/:_id` | troca a rota; não há alias                                                          |
| Lixeira responde 409 `<RECURSO>_ALREADY_ARCHIVED` ou `<RECURSO>_NOT_ARCHIVED` quando o item está do outro lado; 404 fica só para o que não existe                                                                                                          | trata o 409                                                                         |
| `code` de 500 por ação: `<MÓDULO>_<RECURSO>_<AÇÃO>_ERROR`; tag de log `[<módulo>/<recurso> > <ação>]`                                                                                                                                                      | alerta e integração trocam o código e o filtro de log                               |
| Outros códigos: `POST /files` acima do teto dá 422 `FILE_TOO_LARGE` (era 413); e-mail em uso na edição de usuário dá `USER_ALREADY_EXISTS`; regra de validação que não serve ao tipo do campo dá 422 `INVALID_FIELD_VALIDATION` na edição                  | ajusta o tratamento                                                                 |
| Mensagens: com sessão, no idioma da conta (não mais no `Accept-Language`); rótulos com acento; `errors` traduzido                                                                                                                                          | compara o `code`, nunca a `message`                                                 |
| CPF, CNPJ e telefone gravados e devolvidos só com dígitos                                                                                                                                                                                                  | lê e monta sem máscara; a API aceita com ou sem                                     |
| Escrita com cookie de sessão e sem `Origin` dá 403 `FORBIDDEN`                                                                                                                                                                                             | script que reaproveita o cookie manda o `Origin` do app                             |
| Token de acesso vale 15 minutos (era 24 horas)                                                                                                                                                                                                             | renova por `POST /authentication/refresh-token`                                     |
| Todo `/storage/*` exige URL assinada (403 sem ela), exceto logo e fundo do login                                                                                                                                                                           | pede o link de novo ao sistema                                                      |
| `POST /tables/imports/file`: `totalRows` conta até o teto de 50 mil linhas; `truncated` diz que havia mais                                                                                                                                                 | não usa `totalRows` como total do arquivo                                           |
| Ícone de menu só aceita endereço do storage desta instalação ou `null` (400 no resto)                                                                                                                                                                      | manda só esses                                                                      |
| Catálogo de apps: 404 `REPOSITORY_CATALOG_NOT_PUBLISHED` até o MASTER publicar                                                                                                                                                                             | instalação que lê o catálogo aponta para a central                                  |
| Socket de notificações renova a sessão pelo `code` da recusa                                                                                                                                                                                               | API e app sobem juntos                                                              |
| Cofre de senhas: `/e/apps/senhas/**` → `/e/apps/passwords/**`, códigos `SENHAS_*` → `PASSWORDS_*`; `GET /e/core/repository/apps` e o `renamed` do `install` com chaves em inglês                                                                           | troca o caminho, o código e as chaves lidas                                         |
| 2xx sem corpo é `204`: `sign-in`, `refresh-token` e `sign-up` (eram 200/201), recuperação de senha, `DELETE /tables/:slug` e as exclusões e o arquivar/desarquivar que devolviam `null`                                                                    | aceita `204` e corpo vazio; não compara `200`/`201`                                 |
| Campo omitível da edição com `null` ou `''` dá 422 `VALIDATION_ERROR` (era ignorado); `PATCH /user-group/:_id` com `permissions: []` dá 422 (era 400 `INVALID_PARAMETERS`)                                                                                 | omite a chave que não muda; `null` só onde a rota limpa o valor (descrição, ícone…) |
| Token de sessão com `iss` (`lowcodejs-api`) e `aud` (`lowcodejs-app`); token antigo dá 401                                                                                                                                                                 | entra de novo uma vez; quem valida o JWT por fora confere `iss`/`aud`               |
| `PUT /profile` com e-mail novo não troca o e-mail na hora: fica pendente até o link no endereço novo                                                                                                                                                       | lê o e-mail de acesso depois da confirmação, não da resposta do `PUT`               |
| Texto rico com link fora de `http`, `https` e `mailto` dá 422 ao gravar (`tel:` saiu também de menu e botões)                                                                                                                                              | grava só esses esquemas                                                             |
| Nome de campo reservado (`constructor`, `prototype`, `__proto__`, `_id`, começo com `$`, com ponto) dá 422                                                                                                                                                 | escolhe outro nome                                                                  |
| Resposta com sessão sai com `Cache-Control: private, no-store`                                                                                                                                                                                             | proxy ou CDN na frente não guarda resposta autenticada                              |

**10. Verificação final.**

```sh
curl -fsS <APP_SERVER_URL>/health-check
curl -fsS <APP_SERVER_URL>/version            # commit da versão nova
curl -fsS <APP_CLIENT_URL>/health-check
dc ps                                         # mongo, redis, api e app healthy; migrate saiu com 0
dc logs api --since 10m | grep -iE 'error|TRUST_PROXY|ALLOWED_ORIGINS'   # vazio
```

No navegador: entre com uma conta; abra uma tabela, crie, edite e exclua um registro (passa pela
transação do replica set); envie um arquivo num campo e abra-o (URL assinada e dono do
`_storage/`; com S3/R2, sem bloqueio de CSP no console); crie um campo numa tabela de teste.
Tudo certo, guarde o `.env.antes-da-atualizacao` junto do backup, fora do servidor, e apague a
cópia local.

## 10. Escala e limites conhecidos

- Workers BullMQ no mesmo processo da API, com concorrência por `EMAIL_WORKER_CONCURRENCY` e
  `STORAGE_MIGRATION_CONCURRENCY`. Não há serviço de worker separado.
- Cache de metadado de storage (decisão #5) e do `RowStore` são por processo: com várias réplicas,
  cada uma aquece o seu.
- `DATA_DRIVER` imutável: trocar de banco exige instalação nova.
- No Postgres, o lote de reorder e move-list faz uma ida por statement dentro da transação;
  aceitável até centenas de cartões no kanban.
- Duas tabelas com FK cruzada compiladas em transações opostas podem dar deadlock (40P01) no
  primeiro `open()` do processo.
- Extensões rodam sem sandbox; só o código dos métodos da tabela roda no `isolated-vm`, num processo
  filho (`bin/vm-child`, decisão #68) forkado no primeiro script e encerrado no desligamento: o
  container ganha um processo Node a mais (memória própria, fora do heap da API) e o `SIGTERM` da
  API leva o filho junto.
