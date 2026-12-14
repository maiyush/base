# Plano: User Metadata + Templates da área administrativa

## Contexto

O dono pediu duas capacidades nativas no core do LowCodeJS:

1. **User Metadata**: o MASTER cria **grupos de campos** que estendem o usuário (Departamento,
   Telefone, CPF...). Hoje `users` (`backend/app/models/user.ts`) só tem name, email, password,
   status, group, groups, notificationsEnabled e sessionVersion. Não há como estender sem código.
2. **Templates**: trocar fontes, cores de botão e tokens do design system do frontend admin,
   no estilo WordPress/Joomla: uma pasta `templates/` na raiz, cada subpasta é um template, e uma
   nova opção no core (Setting) escolhe o ativo.

Decisões tomadas com o dono nesta sessão:
- Metadata: **modelo próprio, sem escopo** (`user-metadata-groups`) no formato de
  `IGroupConfiguration`/`IField`; valores em `users.metadata.<grupoSlug>.<campoSlug>`. Só MASTER
  gerencia os grupos. (Opção 2 do pedido, adaptada: usuário é da instalação e tabela é por workspace.)
- Templates: **lidos pelo backend** no boot (molde do `ExtensionService`), servidos por rota pública;
  novo template = soltar pasta + reiniciar, sem rebuild do frontend.
- Escopo: **template da instalação** (Setting `TEMPLATE`) **+ ajustes finos** (cor primária, raio,
  fonte) em Configurações › Aparência; workspaces herdam.

Fatos da exploração que moldam o plano:
- Sistema (users, settings, fields, tables) **sempre em Mongo** (RULES §3, decisão #7): nenhum
  repositório Postgres nem migration de Postgres. A suíte e2e ainda roda nos dois drivers.
- `RowPayloadValidatorContractService.validate(payload, fields, groups)`
  (`backend/app/services/row/internal/payload-validator/payload-validator.service.ts`) é puro e
  valida tipo/formato/required sem tabela → reutilizar para validar metadata.
- `Field.allowedInGroup(type)` (`backend/app/domain/field/field.entity.ts:197`) define os tipos
  aceitos em grupo → reutilizar como lista de tipos permitidos.
- `E_FIELD_FORMAT` já tem PHONE, CPF, CNPJ, EMAIL; `E_FIELD_VALIDATION` tem IS_CPF, IS_PHONE.
- CSP do frontend (`frontend/src/lib/content-security-policy.ts`): `font-src 'self' data:`,
  `style-src 'self' 'unsafe-inline'` → precisa incluir a origem da API em `style-src`/`font-src`.
- Dockerfiles copiam só `shared/`, `backend/`, `frontend/`; `.dockerignore` exclui `**/*.md`.
- Nenhuma tarefa existente em `docs/TASKS.md` cobre isso; a 6.13 (tema/tokens) é vizinha.

## Regras que o implementador NÃO pode furar

- Ler antes: `AGENTS.md`, `docs/MEMORY.md`, `docs/TASKS.md`, `backend/AGENTS.md`,
  `frontend/AGENTS.md`, `_standards/{backend,frontend,domain,typescript,documentation}.md`,
  `docs/RULES.md` §2–§5. Para cada lib tocada, abrir a entrada em `_doc-lib/<lib>.md` **e a página
  oficial do link** (fastify, mongodb, zod, react-hook-form, tanstack-router, tanstack-start,
  tailwindcss, shadcn, base-ui) e citar no commit.
- Código: sem ternário, sem `any`, sem `as`, sem `!`, `type` (nunca `interface`), `Merge` em vez de
  `&`, lookup com `satisfies Record`, async/await, identificadores em inglês, texto de UI em pt-BR.
- Backend: uma pasta por ação `features/<módulo>/<recurso>/<ação>/` com `.controller.ts`,
  `.use-case.ts`, `.unit.spec.ts`, `.spec.ts`; nomes `<Módulo><Recurso><Ação>UseCase` etc.;
  código de erro 500 `<MÓDULO>_<RECURSO>_<AÇÃO>_ERROR`; feature não importa feature; só o
  repository dono escreve na coleção; regra de negócio na entidade de domínio (Either).
- **Perguntar ao dono antes** (RULES §2): mudar `Dockerfile-production`/deploy, adicionar
  dependência, criar migration, editar `docs/PRD.md`, afrouxar `authz-baseline.json`.
  Este plano evita migration (defaults no modelo) e dependência nova.
- Gerados: nunca editar à mão `backend/openapi.json` / `schema.generated.ts` → `pnpm openapi:generate`;
  depois `pnpm authz:check --write`.
- Novo modelo declara `scoped` (aqui `scoped: false`) e entra em `GLOBAL_BY_DESIGN` de
  `backend/scripts/scope-check.ts` com o motivo.
- Novo campo do Setting só aparece no `/setting` se entrar na allowlist (decisão #26) e no
  `PUBLIC_DEFAULTS` de `features/setting/settings/public/public.use-case.ts` se for público.
- Commits atômicos, tipo em inglês + descrição pt-BR, cabeçalho ≤72, autor
  `Jhollyfer Rodrigues <jhollyfer.fr@gmail.com>`, sem co-autor/trailer de agente. Push na `develop`
  (dispara deploy no Coolify: só com `pnpm check` verde nos dois apps).

---

## Parte A · User Metadata

### A1. Backend: definição dos grupos (novo recurso, molde do Menu)

Novo agregado `UserMetadataGroup` = `{ _id, slug, name, description, order, fields: IField-like[],
active, createdAt, updatedAt, trashed }`. Os campos ficam **embutidos** no grupo (não na coleção
`fields`, que é `scoped: true`), com o mesmo shape de `IField` restrito ao que faz sentido:
`slug, label, type, required, multiple, format, validations, dropdown, category, widthInForm,
permissions { selfEdit: boolean, visibleInList: boolean }`.

Arquivos (seguir `backend/app/{models,domain,repositories}/menu*` e `features/menu/menus/*`):
- `backend/app/core/entity/user-metadata.entity.ts` (tipos `IUserMetadataGroup`,
  `IUserMetadataField`, `UserMetadataValues = Record<groupSlug, Record<fieldSlug, unknown>>`),
  reexportar em `#core/entity`.
- `backend/app/models/user-metadata-group.ts` (`defineModel`, coleção `user-metadata-groups`,
  `scoped: false`, `softDelete`, índice único `slug`).
- `backend/app/domain/user-metadata-group/{user-metadata-group.entity.ts,.errors.ts,.unit.spec.ts}`:
  regras `create`, `rename`, `addField`, `updateField`, `removeField`, `reorder`; rejeita tipo onde
  `Field.allowedInGroup(type)` é falso e também RELATIONSHIP/FIELD_GROUP/REACTION/EVALUATION
  (lista própria `ALLOWED_IN_USER_METADATA satisfies Record<FieldType, boolean>`); slug único dentro
  do grupo; slug do grupo imutável depois de criado (é chave dos valores).
- `backend/app/repositories/user-metadata-group/{.repository.ts,.mongo.repository.ts,.memory.repository.ts,.repository.e2e.spec.ts}`.
- Features `backend/app/features/user/metadata-groups/` com ações:
  `list` (GET `/user-metadata-groups`, autenticado: qualquer usuário logado lê a definição, pois o
  perfil precisa renderizar), `show`, `create`, `update`, `delete` (soft), `fields-create`,
  `fields-update`, `fields-delete`, `reorder`. Escrita protegida com
  `onRequest: [AuthenticationMiddleware.hook({optional:false}), RoleMiddleware.hook([E_ROLE.MASTER])]`
  (padrão de `features/setting/settings/test-email/test-email.controller.ts:41`).
  Validators em `metadata-groups.validator.ts` (Zod, um por ação; Update escrito à mão, decisão #35).
  Presenter `metadata-groups.presenter.ts`. `_shared.metadata-group-refusal.ts` traduz erros de domínio.
- Remover campo/grupo **não apaga valores** já gravados; a leitura ignora chaves sem definição
  (registrar isso em DECISIONS).

### A2. Backend: valores no usuário

- `backend/app/models/user.ts`: novo campo `metadata` (`kind: object`, `default: {}`); `IUser` em
  `backend/app/core/entity/auth.entity.ts:154` ganha `metadata: UserMetadataValues`; `UserProps`
  em `backend/app/domain/user/user.entity.ts` também. Sem migration: documento antigo sem a chave
  é lido como `{}` (conferir como `defineModel` aplica default na leitura; se não aplicar, normalizar
  no `restore` da entidade).
- Serviço puro `backend/app/services/user-metadata/user-metadata-validator.service.ts` (contrato +
  impl, registrado pelo DI): recebe `groups` e o payload `metadata`, converte cada grupo em
  `IField[]` e chama `RowPayloadValidatorContractService.validate(...)` por grupo; aplica também as
  regras de `E_FIELD_VALIDATION` que não dependem de tabela (IS_CPF, IS_PHONE, NOT_EMPTY... das
  `services/field/field-validation/rules/*`); **IS_UNIQUE fica fora** nesta entrega (documentar).
  Remove chaves desconhecidas. Retorna `Either<Record<path,msg>, UserMetadataValues>`.
- `users/create` e `users/update`: validator aceita `metadata: z.record(z.string(), ...).optional()`;
  use-case carrega grupos ativos, valida pelo serviço, grava via entidade `User.changeMetadata()`.
- `profile/update`: aceita `metadata`, mas só grava campos com `permissions.selfEdit === true`;
  o resto vem do valor atual.
- `profile/show`, `users/show`, `users/paginated`: `UserPresenter.response` já repassa o que está em
  `IUser`; conferir que `metadata` sai. `users/export-csv`: acrescentar colunas `grupo.campo`.
- Busca/filtro em `users/paginated` por metadata: **fora do escopo** (anotar em TASKS como próximo).

### A3. Frontend

- Tipos em `frontend/src/lib/interfaces.ts` (`IUserMetadataGroup`, `IUserMetadataField`,
  `IUser.metadata`) e payloads em `lib/payloads.ts`.
- Queries/mutations: `integrations/tanstack-query/queries/user-metadata-group.ts` e
  `mutations/user-metadata-group.ts`; chave `queryKeys.user.metadataGroups.*` em
  `hooks/tanstack-query/_query-keys.ts`.
- Tela de gestão (só MASTER) no molde de recurso `_standards/frontend.md` §1.2:
  `frontend/src/routes/_private/user-metadata-groups/{index.tsx,index.lazy.tsx,new.lazy.tsx,$groupId/index(.lazy).tsx,$groupId/edit(.lazy).tsx,-components/*}`.
  Editor de campos reaproveita o formulário de criação de campo de tabela onde der (procurar o
  componente de `routes/_private/tables/$slug/fields`), limitando os tipos. Item de menu/sidebar
  visível só para MASTER. Dialogs seguem a skill `dialog-pattern`.
- Renderização dos campos: mover `render-row-form-field.tsx` e os `TableRow*Field` necessários de
  `routes/_private/tables/$slug/-components/table-row/` para
  `frontend/src/components/common/dynamic-field/` (agora 2+ rotas usam; regra de `components/common`),
  ajustando imports da tabela sem mudar comportamento (commit `refactor` separado).
- Formulários de usuário: `routes/_private/users/-components/{form-create,form-edit,form-fields,user-view}.tsx`
  e perfil `routes/_private/profile/-components/{detail,profile-fields,profile-view}.tsx`: um
  `FieldSet` por grupo (`FieldLegend` = nome do grupo) com os campos. Como os forms usam
  `zodResolver` (as `rules` por campo são ignoradas), compor o resolver: Zod para os campos fixos
  + `buildFieldValidator` (`lib/table.ts:839`) para `metadata.*` num resolver composto em
  `lib/user-metadata.ts` (com teste). No perfil, campo sem `selfEdit` aparece só leitura.
- Validators do frontend em `validators/user/` com par no backend (`pnpm validators:check`).

### A4. Testes de A
- Unit: entidade do grupo, serviço validador (CPF/telefone/required/chave desconhecida), use-cases
  create/update user e profile com memory repos (`backend/tests/*-fixtures.ts`).
- E2E backend (`*.spec.ts`, Mongo **e** `pnpm test:e2e:postgres`): CRUD de grupos (403 para não
  MASTER), criar usuário com metadata válida/inválida, perfil não altera campo sem selfEdit.
- Frontend: unit do resolver composto; Playwright `frontend/e2e/admin-user-metadata.spec.ts`
  (MASTER cria grupo "Dados funcionais" com Departamento/Telefone/CPF, preenche no usuário, vê no
  detalhe e no perfil).

---

## Parte B · Templates (tema da área administrativa)

### B1. Pasta `templates/` na raiz

```
templates/
  default/                 # replica exatamente os tokens atuais de styles.css (nada muda visualmente)
    template.json
    theme.css
    preview.webp
  corporate/               # exemplo 2: outra paleta + fonte
    template.json
    theme.css
    fonts/inter-*.woff2
    preview.webp
  README.md                # como criar um template (não entra na imagem por causa do .dockerignore; ok)
```

`template.json` (manifesto, validado com Zod no boot):
`{ id (= nome da pasta), name, version, author, description, preview, fonts: [{ family, file, weight, style }],
supports: { darkMode: true }, customizable: ["primary","radius","fontSans","fontHeading"] }`.

`theme.css` só pode declarar variáveis CSS dentro de `:root[data-template="<id>"]` e
`:root[data-template="<id>"].dark` (os mesmos nomes de `frontend/src/styles.css`: `--primary`,
`--primary-foreground`, `--radius`, `--font-geist-sans`, `--sidebar*`, `--chart-*`...) e
`@font-face` apontando para `./fonts/*`. O scanner rejeita template com seletor fora disso
(sanitização simples por regex de seletores + bloqueio de `url(` fora de `./fonts/` e de `@import`).

### B2. Backend

- `backend/app/services/template/{template-contract.service.ts,template.service.ts,template-scan.spec.ts}`:
  no boot varre `TEMPLATES_DIR` (default `<repo>/templates`; em produção `/app/templates`), valida
  manifesto e CSS, mantém em memória o catálogo (sem coleção no banco: a pasta é a fonte de verdade;
  registrar em DECISIONS). Template inválido loga erro e é ignorado, sem derrubar o processo (como
  `ExtensionService`). `default` é obrigatório.
- Variável `TEMPLATES_DIR` → `docs/ENV.md` + `backend/.env.example` (+ `start/env.ts`).
- Rotas (feature `backend/app/features/setting/templates/`):
  - `list` GET `/templates` (MASTER ou `MANAGE_SETTINGS`): catálogo com `id,name,version,author,description,previewUrl,customizable`.
  - `stylesheet` GET `/templates/:id/theme.css` (**pública**, `config: PUBLIC_ROUTE`), `Content-Type: text/css`,
    `Cache-Control: public, max-age=31536000, immutable` (URL leva `?v=<version>`), reescreve
    `./fonts/x` para `/templates/:id/fonts/x`.
  - `asset` GET `/templates/:id/fonts/:file` e `/templates/:id/preview` (públicas), com path
    traversal bloqueado (só nomes listados no manifesto) e MIME por extensão (woff2/woff/webp/png).
  - Registrar as rotas públicas em `docs/SECURITY.md` §2.
- Setting (instalação; workspace herda): novas chaves em `backend/app/models/setting.ts`,
  `ISetting` (`core/entity/setting.entity.ts`), `SETTING_BRAND_DEFAULTS`, `settingUpdateBody()`:
  `TEMPLATE: string` (default `"default"`), `TEMPLATE_PRIMARY_COLOR: string|null` (hex validado),
  `TEMPLATE_RADIUS: string|null` (`0rem`–`1.5rem`), `TEMPLATE_FONT_SANS: string|null` (só
  famílias declaradas no manifesto do template ativo ou stack de sistema).
  Incluir as chaves como **instance-only** (prefixo/lista de `domain/setting/setting.entity.ts`)
  e em `MASTER_ONLY_KEYS` de `settings/update/update.use-case.ts`. `update` valida que `TEMPLATE`
  existe no catálogo e que o ajuste está em `customizable`.
  Allowlist do `/setting` (decisão #26) e `PUBLIC_DEFAULTS` + mapeamento em `public.use-case.ts`
  (o login também é tematizado). `public` devolve também `TEMPLATE_VERSION` para o cache-busting.

### B3. Frontend

- `frontend/src/routes/__root.tsx`: `getSystemSettings` passa a trazer `template`, `templateVersion`
  e os ajustes. Em `head()`, **depois** do `appCss`, adicionar
  `{ rel: 'stylesheet', href: `${baseUrl}/templates/${template}/theme.css?v=${version}` }`;
  em `RootDocument`, `<html data-template={template}>`. Ajustes finos viram um `<style>` com as
  variáveis (`--primary`, `--radius`, `--font-geist-sans`) sob `:root[data-template]` gerado por
  função pura `lib/template-style.ts` (com teste; escapa/valida valores de novo no cliente).
  Calcular `--primary-foreground` por contraste (oklch L) para manter o axe verde.
- CSP `frontend/src/lib/content-security-policy.ts`: incluir `${api}` em `style-src` e `font-src`
  (+ teste existente da CSP).
- Configurações › Aparência (`routes/_private/settings/-components/settings-sections.tsx`): novo
  card `card-template.tsx` (+ view em `settings-view.tsx`): grade de templates com preview, nome,
  autor; seleção; abaixo, ajustes permitidos (`customizable`): cor primária (input color + hex),
  raio (select), fonte (select das fontes do manifesto). Prévia ao vivo aplicando o `<style>` local
  antes de salvar. Atualizar `settings-constants.ts`, `ISetting`, `SettingUpdatePayload`,
  `validators/setting/settings.validator.ts`, `buildSettingFormValues`/`buildSettingPayload`.
  Ao salvar, `router.invalidate()` já recarrega o root loader.
- `docs/DESIGN.md` §1–§2: explicar que `styles.css` é o template `default` e que templates só
  sobrescrevem tokens existentes (nunca classes); manter os tokens em sincronia com `templates/default/theme.css`
  (teste unit que compara as variáveis de `:root` de `styles.css` com as de `templates/default/theme.css`).

### B4. Deploy (PERGUNTAR ao dono antes de commitar)
- `backend/Dockerfile-production`: `COPY templates/ templates/` no estágio de build e cópia para a
  imagem final (`/app/templates`); `TEMPLATES_DIR` no `docker-compose.oficial.yml`. Opcional
  documentar volume para templates de terceiros sem rebuild.

### B5. Testes de B
- Unit backend: scanner (manifesto inválido, CSS com seletor proibido, `@import`, traversal),
  use-case `update` (template inexistente, ajuste não permitido, não MASTER).
- E2E backend (Mongo e Postgres): GET `/templates` (403 sem permissão), `/templates/default/theme.css`
  público com cache header, fonte inexistente 404, `PUT /setting` com `TEMPLATE`.
- Frontend: unit `template-style.ts`, CSP; Playwright `frontend/e2e/admin-templates.spec.ts`
  (troca para `corporate`, confere `data-template` e a cor computada de um botão primário; volta
  ao default) e rodar `cross-a11y-dark.spec.ts` com o template de exemplo.

---

## Documentação no mesmo commit de cada parte (`_standards/documentation.md` §5)
- `docs/TASKS.md`: a seção "Fase 12 · Metadados do usuário e templates" (12.1 a 12.8) já existe;
  atualizar o status de cada tarefa no commit que a fecha.
- `docs/MEMORY.md` (Parou em / Próximos passos), `docs/CHANGELOG.md` `[Não lançado]`,
  `docs/DECISIONS.md` (próximo número livre, hoje #44: metadata em modelo próprio sem escopo e valores no usuário; #45: templates
  lidos do disco pelo backend, sem coleção, ativo na instalação), `docs/USER-FLOWS.md` (gerir grupos
  de metadata; escolher template), `docs/ARCHITECTURE.md` §5 (User.metadata, UserMetadataGroup,
  Setting TEMPLATE*), `docs/SECURITY.md` §2 (rotas públicas de template, dado pessoal CPF/telefone
  em metadata), `docs/TEST-PLAN.md` §3 (novas rotas), `docs/ENV.md` + `.env.example`.
- `docs/PRD.md`: **não editar**; pedir ao dono para incluir o escopo.

## Ordem de execução (commits atômicos)
1. `refactor(frontend)`: mover renderizador de campo para `components/common/dynamic-field/`.
2. `feat(user)`: modelo, domínio, repository e CRUD de grupos de metadata (+ openapi, authz, testes).
3. `feat(user)`: `metadata` no usuário, validação e perfil (+ testes).
4. `feat(frontend)`: telas de grupos e campos nos forms de usuário/perfil (+ e2e).
5. `feat(setting)`: scanner de templates, rotas públicas e chaves TEMPLATE* (+ testes).
6. `feat(frontend)`: aplicar template no root, CSP, card de Aparência (+ e2e).
7. `chore(deploy)`: Dockerfile/compose com `templates/` (após OK do dono).
8. `docs`: o que não foi junto nos commits acima.

## Prompt para a outra sessão (Sonnet 5.5)

> Trabalhe na branch `develop` de `lowcodejs/lowcodejs`. Implemente o plano em
> `docs/plans/user-metadata-and-templates.md` (tarefas 12.1 a 12.8 de `docs/TASKS.md`).
> Antes de qualquer código: siga `AGENTS.md` (MEMORY → TASKS → `_standards/` → `_doc-lib/` com a
> página oficial aberta → `backend/AGENTS.md`/`frontend/AGENTS.md`) e a skill `code-pattern`.
> Execute na "Ordem de execução", um commit atômico por passo, rodando a "Verificação" do passo antes
> de cada push. Pare e me pergunte antes de: mexer em Dockerfile/compose, criar migration, adicionar
> dependência, editar `docs/PRD.md` ou afrouxar `authz-baseline.json`. Se o template ativo sumir do
> disco, o sistema usa `default`. Não implemente busca por metadata nem IS_UNIQUE em metadata
> (registre como próximos passos em TASKS). Responda em pt-BR.

## Verificação ponta a ponta
- `pnpm --filter ./backend check && pnpm --filter ./backend check:guards`
- `pnpm --filter ./backend test:e2e` e `pnpm --filter ./backend test:e2e:postgres`
  (infra em `backend/docker-compose.yml`)
- `pnpm --filter ./frontend check && pnpm --filter ./frontend test:unit`
- `pnpm --filter ./frontend test:e2e` (specs novas + `admin-users`, `admin-profile`,
  `admin-settings`, `tables-field-group`, `cross-a11y-dark`, `misc-theme`)
- Manual (skill `run`): subir o app, como MASTER criar grupo com CPF inválido → erro; válido → aparece
  em usuário e perfil; trocar template para `corporate` → login e admin mudam fonte/cor sem rebuild;
  remover a pasta `corporate` e reiniciar → sistema cai para `default` sem erro.
