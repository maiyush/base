#!/usr/bin/env node
/**
 * make:extension — LowCodeJS extension boilerplate generator.
 *
 * Creates the structure of an extension (PLUGIN | MODULE | TOOL) on both sides of the
 * monorepo (canonical backend + frontend UI). The backend comes out as a vertical slice
 * (`<recurso>/create/` + validator, model and repository with contract, Mongo and
 * memory), like the extensions migrated in 6.33 (`architecture.md` §3.1).
 *
 * Usage:
 *   pnpm make:extension                       # interactive mode
 *   pnpm make:extension --type plugin --id hello-table
 *   pnpm make:extension --type tool --pkg core --id merge-tables --with-backend --resource merges
 *
 * Flags:
 *   --type <plugin|module|tool>   extension type
 *   --pkg <slug>                  package (default: core)
 *   --id <slug>                   extension id (= folder name)
 *   --name "<Name>"               human label (default: derived from the id)
 *   --description "<text>"        description
 *   --icon <PhosphorName>         @phosphor-icons/react icon (e.g. SparkleIcon)
 *   --author "<name>"             author (default: LowcodeJS)
 *   --slots a,b                   PLUGIN: slots (default: table.actions)
 *   --submenu <group>             TOOL: group in the Tools submenu
 *   --roles MASTER,ADMINISTRATOR  permissions.view (MODULE/TOOL)
 *   --with-backend                generates the backend vertical slice
 *   --no-backend                  does not generate the backend (even for TOOL)
 *   --resource <plural>           slice resource (default: items)
 *   --root <dir>                  monorepo root (default: this repository)
 *   --force                       overwrites existing files
 *   --yes                         asks no questions (uses flags + defaults)
 */

import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { argv, exit, stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

import { format, resolveConfig } from 'prettier'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text) {
  process.stdout.write(`${text}\n`)
}

function writeErr(text) {
  process.stderr.write(`${text}\n`)
}

const REPOSITORY_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
)

// Kebab-case: the id, the package and the resource become folders, and `pattern:check`
// refuses a path outside kebab-case (`architecture.md` §3).
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const VALID_ROLES = ['MASTER', 'ADMINISTRATOR', 'MANAGER', 'REGISTERED']

const TYPES = {
  plugin: { folder: 'plugins', enum: 'PLUGIN' },
  module: { folder: 'modules', enum: 'MODULE' },
  tool: { folder: 'tools', enum: 'TOOL' },
}

// Slots already installed in core (they actually render). See the skill §3.
const INSTALLED_SLOTS = ['table.actions', 'table.filters', 'table.row.actions']
// Reserved slots — declared in the catalog but still without <ExtensionSlot> in the JSX.
const RESERVED_SLOTS = [
  'tables-page.actions',
  'tables-page.row.actions',
  'table.bulk-actions',
  'app.header.right',
  'app.dashboard.widgets',
]

// ── helpers ──────────────────────────────────────────────────────────────

function parseArgs(args) {
  const flags = {}
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (!a.startsWith('--')) continue
    const eq = a.indexOf('=')
    if (eq !== -1) {
      flags[a.slice(2, eq)] = a.slice(eq + 1)
    } else {
      const key = a.slice(2)
      const next = args[i + 1]
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    }
  }
  return flags
}

const c = {
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
}

function fail(msg) {
  writeErr(c.red(`\n✖ ${msg}\n`))
  exit(1)
}

function toPascalCase(slug) {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('')
}

function toTitleCase(slug) {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ')
}

function toConstantCase(slug) {
  return slug.replace(/[-\s]/g, '_').toUpperCase()
}

/** String literal with single quotes (project style through Prettier). */
function singleQuote(str) {
  return `'${String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

/** Collapses arrays of short strings into one line, as Prettier does. */
function inlineStringArrays(json) {
  return json.replace(/\[\n\s*((?:"[^"]*",?\s*\n?\s*)+)\]/g, (_m, inner) => {
    const items = inner.match(/"[^"]*"/g) || []
    return `[${items.join(', ')}]`
  })
}

// ── template: manifest.json ──────────────────────────────────────────────

function manifestJson(cfg) {
  const m = {
    id: cfg.id,
    type: TYPES[cfg.type].enum,
    name: cfg.name,
  }
  if (cfg.description) m.description = cfg.description
  m.version = '1.0.0'
  if (cfg.author) m.author = cfg.author
  if (cfg.icon) m.icon = cfg.icon

  if (cfg.type === 'plugin') {
    m.placement = { slots: cfg.slots }
  }
  if (cfg.type === 'module') {
    m.route = `/e/${cfg.pkg}/${cfg.id}`
    m.permissions = { view: cfg.roles }
  }
  if (cfg.type === 'tool') {
    if (cfg.submenu) m.tool = { submenu: cfg.submenu }
    // No `permissions.view` by default: what guards the tool is its own
    // capability (`PermissionMiddleware` + gate in the entry). `view` filters the
    // **sidebar** by group slug, and `['MASTER']` would hide the tool from whoever
    // got the capability in a regular group.
    if (cfg.roles.length) m.permissions = { view: cfg.roles }
  }
  m.requires = { lowcodejs: '>=1.0.0' }

  return inlineStringArrays(JSON.stringify(m, null, 2)) + '\n'
}

// ── template: frontend index.tsx ───────────────────────────────────────────
//
// The templates copy the shape of the real extensions in `frontend/src/extensions/core`
// (`plugins/copy-record-link`, `tools/generate-test-data`): icons from
// `@phosphor-icons/react`, toast from `sonner`, `type` instead of `interface`, the
// Base UI `render` prop (there is no `asChild`) and the named exports of
// `page-shell` (`PageShellHeader`, not `PageShell.Header`).

function pluginActionsEntry(cfg) {
  const Comp = toPascalCase(cfg.id)
  const icon = cfg.icon || 'SparkleIcon'
  return `import { ${icon} } from '@phosphor-icons/react';
import React from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Table } from '@/lib/interfaces';

type Props = {
  /** Tabela em foco. Recebida via context do \`<ExtensionSlot id="table.actions">\`. */
  table?: Table;
  slug?: string;
};

export default function ${Comp}({ table }: Props): React.JSX.Element {
  let label = '${cfg.name}';
  if (table) label = \`${cfg.name}: \${table.name}\`;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => {
              // TODO: lógica do plugin
              toast.info(label);
            }}
            data-test-id="plugin-${cfg.id}"
          >
            <${icon} />
            <span className="sr-only">{label}</span>
          </Button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
`
}

function pluginRowActionsEntry(cfg) {
  const Comp = toPascalCase(cfg.id)
  const icon = cfg.icon || 'SparkleIcon'
  return `import { ${icon} } from '@phosphor-icons/react';
import React from 'react';
import { toast } from 'sonner';

import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import type { Row, Table } from '@/lib/interfaces';

type Props = {
  /** Tabela em foco. Recebida via context do \`<ExtensionSlot id="table.row.actions">\`. */
  table?: Table;
  /** Registro da linha onde o dropdown foi aberto. */
  row: Row;
  /** Slug da tabela atual. */
  slug: string;
};

export default function ${Comp}({ row }: Props): React.JSX.Element {
  return (
    <DropdownMenuItem
      onClick={() => {
        // TODO: ação na row específica (row._id é o id do registro)
        toast.info('${cfg.name}', { description: row._id });
      }}
      data-test-id="plugin-${cfg.id}"
    >
      <${icon} />
      ${cfg.name}
    </DropdownMenuItem>
  );
}
`
}

function pluginFiltersEntry(cfg) {
  const Comp = toPascalCase(cfg.id)
  return `import React from 'react';

import { Field, FieldLabel } from '@/components/ui/field';
import type { IFilterField, Table } from '@/lib/interfaces';

type Props = {
  table?: Table;
  fields: Array<IFilterField>;
};

export default function ${Comp}({
  table: _table,
  fields: _fields,
}: Props): React.JSX.Element {
  return (
    <Field data-test-id="plugin-${cfg.id}">
      <FieldLabel>${cfg.name}</FieldLabel>
      {/* TODO: inputs do filtro custom */}
    </Field>
  );
}
`
}

function moduleEntry(cfg) {
  const Comp = toPascalCase(cfg.id)
  return `import React from 'react';

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '@/components/common/page-shell';

export default function ${Comp}(): React.JSX.Element {
  return (
    <PageShell data-test-id="module-${cfg.id}">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>${cfg.name}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        <p className="text-sm text-muted-foreground">
          TODO: conteúdo do módulo ${cfg.name}.
        </p>
      </PageShellContent>
    </PageShell>
  );
}
`
}

function toolEntry(cfg) {
  const Comp = toPascalCase(cfg.id)
  const capability = `USE_${toConstantCase(cfg.id)}`
  return `import React from 'react';

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '@/components/common/page-shell';
import { AccessDenied } from '@/components/common/route-status/access-denied';
import { usePlaneAccess } from '@/hooks/use-plane-access';

/**
 * Capacidade propria da ferramenta, espelho do \`PermissionMiddleware\` do
 * controller. Precisa existir em \`AREA_CAPABILITY\` (backend), no seed de
 * permissoes e numa migracao de grant — os tres lugares onde \`USE_CLONE_TABLE\`
 * ja esta.
 */
const CAPABILITY = '${capability}';

export default function ${Comp}(): React.JSX.Element {
  const { can, isLoading } = usePlaneAccess();

  if (isLoading) return <React.Fragment />;
  if (!can(CAPABILITY)) return <AccessDenied />;

  return (
    <PageShell data-test-id="tool-${cfg.id}">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>${cfg.name}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        <p className="text-sm text-muted-foreground">
          TODO: form / interface da ferramenta ${cfg.name}.
        </p>
      </PageShellContent>
    </PageShell>
  );
}
`
}

function frontendEntry(cfg) {
  if (cfg.type === 'module') return moduleEntry(cfg)
  if (cfg.type === 'tool') return toolEntry(cfg)
  // plugin — picks the template by the first slot
  const slot = cfg.slots[0]
  if (slot === 'table.row.actions') return pluginRowActionsEntry(cfg)
  if (slot === 'table.filters') return pluginFiltersEntry(cfg)
  return pluginActionsEntry(cfg)
}

// ── template: backend as a vertical slice ──────────────────────────────────
//
// The shape of the extensions migrated in 6.33 (`apps/modules/passwords`,
// `core/tools/clone-table`; `architecture.md` §3 and §3.1): the action is a folder
// (`<recurso>/<acao>/` with controller, use-case, unit and e2e), the validator lives
// at the extension root (`<id>.validator.ts`), the model in `models/` and the
// persistence in `repositories/<entidade>/` (contract + Mongo + memory). The
// di-registry pairs `<e>.repository.ts` with `<e>.mongo.repository.ts`. Class,
// validator, log tag and 500 code derive from the path (`backend.md` §3).

/** `items` → `item`, `entries` → `entry`: the resource is plural, the entity is not. */
function toSingular(plural) {
  if (plural.endsWith('ies')) return `${plural.slice(0, -3)}y`
  if (plural.endsWith('s')) return plural.slice(0, -1)
  return plural
}

/** The names each backend file derives from the path. */
function backendNames(cfg) {
  const singular = toSingular(cfg.resource)
  const entity = `${cfg.id}-${singular}`
  const routes = {
    plugin: `/plugins/${cfg.id}`,
    module: `/e/${cfg.pkg}/${cfg.id}`,
    tool: `/tools/${cfg.id}`,
  }
  const route = routes[cfg.type]
  return {
    root: `#extensions/${cfg.pkg}/${TYPES[cfg.type].folder}/${cfg.id}`,
    entity,
    Entity: toPascalCase(entity),
    ENTITY: toConstantCase(entity),
    prefix: toPascalCase(cfg.id) + toPascalCase(singular) + 'Create',
    collection:
      `${toConstantCase(cfg.id)}_${toConstantCase(cfg.resource)}`.toLowerCase(),
    tag: `${cfg.id}/${cfg.resource} > create`,
    code: `${toConstantCase(cfg.id)}_${toConstantCase(singular)}_CREATE_ERROR`,
    route,
    path: `${route}/${cfg.resource}`,
  }
}

function modelTs(cfg) {
  const n = backendNames(cfg)
  return `import { defineModel } from '#core/model/define-model'

/** O documento gravado em \`${n.collection}\`: ids como texto. */
export type ${n.Entity}Document = {
  _id: string
  name: string
  createdAt: string
  updatedAt: string
}

/** A forma gravada, para o driver: OpenAPI, indices, cast e escopo. */
export const ${n.ENTITY}_MODEL = defineModel<${n.Entity}Document>({
  name: '${n.Entity}',
  collection: '${n.collection}',
  scoped: true,
  softDelete: false,
  fields: {
    name: { kind: 'string', required: true },
  },
  indexes: [{ keys: { workspace: 1 } }],
})
`
}

function repositoryTs(cfg) {
  const n = backendNames(cfg)
  return `/** O registro como o repository devolve: ids como texto. */
export type ${n.Entity}Record = {
  _id: string
  name: string
  createdAt: Date
  updatedAt: Date
}

/** Os registros de \`${n.entity}\` do ambiente corrente (\`domain.md\` §5). */
export abstract class ${n.Entity}Repository {
  abstract create(data: { name: string }): Promise<${n.Entity}Record>

  abstract findById(id: string): Promise<${n.Entity}Record | null>
}
`
}

function mongoRepositoryTs(cfg) {
  const n = backendNames(cfg)
  return `import { Service } from 'fastify-decorators'

import { Database } from '#repositories/shared/database'
import { idOfOrNull } from '#core/model/object-id'
import type { ${n.Entity}Document } from '${n.root}/models/${n.entity}'
import { ${n.ENTITY}_MODEL } from '${n.root}/models/${n.entity}'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import type { ${n.Entity}Record } from './${n.entity}.repository'
import { ${n.Entity}Repository } from './${n.entity}.repository'

/** A collection, privada ao repository (\`backend-fastify.md\` §4). */
class ${n.Entity}Documents extends MongoDocuments<${n.Entity}Document> {
  constructor() {
    super(Database.systemDb, ${n.ENTITY}_MODEL)
  }
}

@Service()
export default class ${n.Entity}MongoRepository extends ${n.Entity}Repository {
  private readonly documents = new ${n.Entity}Documents()

  async create(data: { name: string }): Promise<${n.Entity}Record> {
    return this.toRecord(await this.documents.create({ ...data }))
  }

  async findById(id: string): Promise<${n.Entity}Record | null> {
    const doc = await this.documents.collection().findOne({ _id: id })
    if (!doc) return null
    return this.toRecord(this.documents.entity(doc))
  }

  private toRecord(document: ${n.Entity}Document): ${n.Entity}Record {
    return {
      _id: idOfOrNull(document._id) ?? '',
      name: document.name,
      createdAt: new Date(document.createdAt),
      updatedAt: new Date(document.updatedAt),
    }
  }
}
`
}

function memoryRepositoryTs(cfg) {
  const n = backendNames(cfg)
  return `import type { ${n.Entity}Record } from './${n.entity}.repository'
import { ${n.Entity}Repository } from './${n.entity}.repository'

/**
 * \`${n.Entity}Repository\` sobre um \`Map\`, para o unit do use-case
 * (\`domain.md\` §5.3). Le e grava por \`structuredClone\`.
 */
export class ${n.Entity}MemoryRepository extends ${n.Entity}Repository {
  private readonly rows = new Map<string, ${n.Entity}Record>()
  private sequence = 0

  async create(data: { name: string }): Promise<${n.Entity}Record> {
    this.sequence += 1
    const at = new Date(Date.UTC(2026, 0, 1) + this.sequence * 1000)
    const row: ${n.Entity}Record = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      name: data.name,
      createdAt: at,
      updatedAt: at,
    }
    this.rows.set(row._id, row)
    return structuredClone(row)
  }

  async findById(id: string): Promise<${n.Entity}Record | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return structuredClone(row)
  }
}
`
}

function validatorTs(cfg) {
  const n = backendNames(cfg)
  // `z` comes from `#core/validator`, never from `zod` (`pattern:check` refuses it):
  // the locale and the messages of the house apply over the configured instance.
  return `import { z } from '#core/validator'

// ── Um validator por rota (\`backend.md\` §3) ─────────────────────────

export const ${n.prefix}Validator = z.object({
  name: z.string().trim().min(1).max(120),
})

export type ${n.prefix}Payload = z.infer<typeof ${n.prefix}Validator>
`
}

function controllerTs(cfg) {
  const n = backendNames(cfg)
  const isTool = cfg.type === 'tool'
  const CONST = toConstantCase(cfg.id)
  const guard = isTool
    ? `        // Capacidade propria da ferramenta (\`MANAGE_TOOLS\` e largo demais):
        // declare \`USE_${CONST}\` em \`core/entity\`, no seed de permissoes e
        // numa migracao de grant, como \`USE_CLONE_TABLE\`.
        PermissionMiddleware.hook(AREA_CAPABILITY.USE_${CONST}),\n`
    : ''
  const permissionImport = isTool
    ? `import { PermissionMiddleware } from '#middleware/permission.middleware'\n`
    : ''
  let entityImport = `import { EXTENSION_TYPE } from '#core/entity'`
  if (isTool)
    entityImport = `import { AREA_CAPABILITY, EXTENSION_TYPE } from '#core/entity'`
  const Base = toPascalCase(cfg.id) + toPascalCase(toSingular(cfg.resource))
  return `import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

${entityImport}
import { SCHEMAS } from '#core/openapi/schema.generated'
import { defineDocs } from '#core/openapi/types'
import { validationOptions } from '#core/validator'
import { ${n.prefix}Validator } from '${n.root}/${cfg.id}.validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
${permissionImport}import HttpResponseService from '#services/http-response/http-response.service'

import ${Base}CreateUseCase from './create.use-case'

/**
 * A unica coisa escrita a mao sobre esta rota. Tag, seguranca, payload,
 * resposta e erros o gerador deriva do codigo: rode \`pnpm openapi:generate\`.
 */
export const docs = defineDocs({
  handle: {
    summary: ${singleQuote(`Cria um registro de ${cfg.name}`)},
  },
})

@Controller({ route: '${n.route}' })
export default class ${Base}CreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: ${Base}CreateUseCase = getInstanceByToken(
      ${Base}CreateUseCase,
    ),
  ) {}

  @POST({
    url: '/${cfg.resource}',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
${guard}        ExtensionActiveMiddleware.hook({
          pkg: '${cfg.pkg}',
          type: EXTENSION_TYPE.${TYPES[cfg.type].enum},
          extensionId: '${cfg.id}',
        }),
      ],
      schema: SCHEMAS['POST ${n.path}'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const body = ${n.prefix}Validator.parse(
      request.body,
      validationOptions(request.locale),
    )
    const result = await this.useCase.execute(
      AuthenticationMiddleware.actor(request),
      body,
    )
    if (result.isLeft()) return this.http.sendError(response, result.value)
    return response.status(201).send(result.value)
  }
}
`
}

function useCaseTs(cfg) {
  const n = backendNames(cfg)
  const Base = toPascalCase(cfg.id) + toPascalCase(toSingular(cfg.resource))
  return `import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import HTTPException from '#exceptions/http.exception'
import type { ${n.prefix}Payload } from '${n.root}/${cfg.id}.validator'
import type { ${n.Entity}Record } from '${n.root}/repositories/${n.entity}/${n.entity}.repository'
import { ${n.Entity}Repository } from '${n.root}/repositories/${n.entity}/${n.entity}.repository'
import I18nService from '#services/i18n/i18n.service'

@Service()
export default class ${Base}CreateUseCase {
  constructor(
    private readonly repository: ${n.Entity}Repository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    actor: Actor,
    payload: ${n.prefix}Payload,
  ): Promise<Either<HTTPException, ${n.Entity}Record>> {
    const t = this.i18n.translator(actor.locale)
    try {
      return right(await this.repository.create({ name: payload.name }))
    } catch (error) {
      logger.error({ err: error }, '[${n.tag}]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          '${n.code}',
        ),
      )
    }
  }
}
`
}

function useCaseUnitSpecTs(cfg) {
  const n = backendNames(cfg)
  const Base = toPascalCase(cfg.id) + toPascalCase(toSingular(cfg.resource))
  return `import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ${n.Entity}MemoryRepository } from '${n.root}/repositories/${n.entity}/${n.entity}.memory.repository'
import { ${n.Entity}Repository } from '${n.root}/repositories/${n.entity}/${n.entity}.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import ${Base}CreateUseCase from './create.use-case'

describe('${n.tag}', () => {
  it('grava o registro e devolve o que ficou no repository', async () => {
    const repository = new ${n.Entity}MemoryRepository()
    const useCase = configureServiceTest({
      service: ${Base}CreateUseCase,
      mocks: [provide(${n.Entity}Repository, repository)],
    })

    const result = await useCase.execute(actorOf('a'.repeat(24)), {
      name: 'Primeiro',
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({ name: 'Primeiro' })
    const stored = await repository.findById('1'.padStart(24, '0'))
    expect(stored?.name).toBe('Primeiro')
  })
})
`
}

function useCaseE2eSpecTs(cfg) {
  const n = backendNames(cfg)
  return `import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E ${n.tag}', () => {
  it('recusa sem sessao', async () => {
    const response = await supertest(kernel.server)
      .post('${n.path}')
      .send({ name: 'Primeiro' })

    expect(response.statusCode).toBe(401)
  })

  // TODO: com sessao (\`createAuthenticatedUser\` de \`#tests/auth-fixtures\`),
  // cria e devolve 201; corpo fora da regra devolve 422 VALIDATION_ERROR.
  it.todo('cria o registro com sessao')
})
`
}

function openapiTs(cfg) {
  const n = backendNames(cfg)
  const key = `${cfg.pkg}/${TYPES[cfg.type].folder}/${cfg.id}`
  return `import type { FeatureResponse } from '#core/openapi/types'
import { ${n.ENTITY}_MODEL } from '${n.root}/models/${n.entity}'

export default {
  '${key}': { model: ${n.ENTITY}_MODEL },
} satisfies Record<string, FeatureResponse>
`
}

// ── main ───────────────────────────────────────────────────────────────────

const HELP = `${c.bold('make:extension')} — gera o boilerplate de uma extensão LowCodeJS.

${c.bold('Uso')}
  pnpm make:extension                       # interativo
  pnpm make:extension --type plugin --id hello-table
  pnpm make:extension --type tool --pkg core --id merge --with-backend

${c.bold('Flags')}
  --type <plugin|module|tool>   tipo da extensão
  --pkg <slug>                  pacote (default: core)
  --id <slug>                   id da extensão (= nome da pasta)
  --name "<Nome>"               label humano (default: derivado do id)
  --description "<texto>"       descrição
  --icon <NomePhosphor>         ícone @phosphor-icons/react (ex: SparkleIcon)
  --author "<nome>"             autor (default: LowcodeJS)
  --slots a,b                   PLUGIN: slots (${INSTALLED_SLOTS.join(', ')})
  --submenu <grupo>             TOOL: grupo no submenu Ferramentas
  --roles MASTER,ADMINISTRATOR  permissions.view (MODULE/TOOL)
  --with-backend                gera a fatia vertical do backend
  --no-backend                  não gera backend (mesmo em TOOL)
  --resource <plural>           recurso da fatia (default: items)
  --root <dir>                  raiz do monorepo (default: este repositório)
  --force                       sobrescreve arquivos existentes
  --yes                         não faz perguntas (usa flags + defaults)
  --help, -h                    mostra esta ajuda
`

async function main() {
  const flags = parseArgs(argv.slice(2))

  if (flags.help || flags.h || argv.includes('-h')) {
    writeOut(HELP)
    return
  }

  const interactive = !flags.yes && stdin.isTTY

  const rl = interactive
    ? createInterface({ input: stdin, output: stdout })
    : null

  const ask = async (question, def) => {
    if (!rl) return def ?? ''
    const suffix = def ? c.dim(` (${def})`) : ''
    const answer = (await rl.question(`${question}${suffix}: `)).trim()
    return answer || def || ''
  }
  const askYesNo = async (question, def) => {
    if (!rl) return def
    const hint = def ? 'S/n' : 's/N'
    const answer = (await rl.question(`${question} ${c.dim(`(${hint})`)}: `))
      .trim()
      .toLowerCase()
    if (!answer) return def
    return ['s', 'sim', 'y', 'yes'].includes(answer)
  }

  try {
    // type
    let type = (flags.type || '').toLowerCase()
    if (!type && rl) {
      type = (
        await ask('Tipo da extensão [plugin|module|tool]', 'plugin')
      ).toLowerCase()
    }
    if (!TYPES[type]) {
      fail(`Tipo inválido: "${type || '(vazio)'}". Use plugin, module ou tool.`)
    }

    // pkg
    const pkg = (flags.pkg || (await ask('Pacote (pkg)', 'core'))).trim()
    if (!SLUG_REGEX.test(pkg)) {
      fail(`pkg inválido: "${pkg}". Use ${SLUG_REGEX}.`)
    }

    // id
    const id = (
      flags.id || (await ask('ID da extensão (= nome da pasta)', ''))
    ).trim()
    if (!id) fail('id é obrigatório.')
    if (!SLUG_REGEX.test(id)) {
      fail(`id inválido: "${id}". Use ${SLUG_REGEX} (ex: hello-table).`)
    }

    // name / description / icon / author
    const name = (
      flags.name || (await ask('Nome (label)', toTitleCase(id)))
    ).trim()
    const description = (
      flags.description || (await ask('Descrição', ''))
    ).trim()
    const icon = (
      flags.icon ||
      (await ask(
        'Ícone Phosphor (@phosphor-icons/react)',
        type === 'plugin' ? 'SparkleIcon' : '',
      ))
    ).trim()
    const author = (flags.author || (await ask('Autor', 'LowcodeJS'))).trim()

    // type-specific
    let slots = []
    let submenu = ''
    let roles = []

    if (type === 'plugin') {
      const raw =
        flags.slots ||
        (await ask(`Slots [${INSTALLED_SLOTS.join(', ')}]`, 'table.actions'))
      slots = String(raw)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      if (slots.length === 0) fail('PLUGIN precisa de ao menos um slot.')
      for (const s of slots) {
        if (RESERVED_SLOTS.includes(s)) {
          writeErr(
            c.yellow(
              `⚠ Slot "${s}" é reservado (sem <ExtensionSlot> no core ainda) — não vai renderizar até ser instalado.`,
            ),
          )
        } else if (!INSTALLED_SLOTS.includes(s)) {
          fail(
            `Slot desconhecido: "${s}". Instalados: ${INSTALLED_SLOTS.join(', ')}.`,
          )
        }
      }
    }

    if (type === 'tool') {
      submenu = (
        flags.submenu || (await ask('Submenu (grupo em Ferramentas)', 'tables'))
      ).trim()
    }

    if (type === 'module' || type === 'tool') {
      const rawRoles =
        flags.roles !== undefined
          ? String(flags.roles)
          : await ask(
              'Roles que enxergam (permissions.view, vazio = todos)',
              type === 'tool' ? 'MASTER' : '',
            )
      roles = String(rawRoles)
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean)
      for (const r of roles) {
        if (!VALID_ROLES.includes(r)) {
          fail(`Role inválida: "${r}". Use ${VALID_ROLES.join(', ')}.`)
        }
      }
    }

    // backend?
    let hasBackend
    if (flags['with-backend']) hasBackend = true
    else if (flags['no-backend']) hasBackend = false
    else if (type === 'tool')
      hasBackend = await askYesNo(
        'Gerar backend (controller/use-case/...)?',
        true,
      )
    else
      hasBackend = await askYesNo(
        'Gerar backend (controller/use-case/...)?',
        false,
      )

    // resource of the vertical slice: a plural noun (`architecture.md` §3)
    let resource = ''
    if (hasBackend) {
      resource = (
        flags.resource || (await ask('Recurso (plural, kebab-case)', 'items'))
      ).trim()
      if (!SLUG_REGEX.test(resource)) {
        fail(`recurso inválido: "${resource}". Use ${SLUG_REGEX} (ex: items).`)
      }
    }

    const force = Boolean(flags.force)
    // `--root`: another monorepo root (the script's unit test generates into a temp dir).
    let ROOT = REPOSITORY_ROOT
    if (typeof flags.root === 'string') ROOT = flags.root

    const cfg = {
      type,
      pkg,
      id,
      name,
      description,
      icon,
      author,
      slots,
      submenu,
      roles,
      hasBackend,
      resource,
    }

    // ── paths and files ──
    const folder = TYPES[type].folder
    const beDir = join(ROOT, 'backend', 'app', 'extensions', pkg, folder, id)
    const feDir = join(ROOT, 'frontend', 'src', 'extensions', pkg, folder, id)

    const files = [
      [join(beDir, 'manifest.json'), manifestJson(cfg)],
      [join(feDir, 'index.tsx'), frontendEntry(cfg)],
    ]
    if (hasBackend) {
      const { entity } = backendNames(cfg)
      const action = join(beDir, resource, 'create')
      const repository = join(beDir, 'repositories', entity)
      files.push(
        [join(beDir, 'openapi.ts'), openapiTs(cfg)],
        [join(beDir, `${id}.validator.ts`), validatorTs(cfg)],
        [join(beDir, 'models', `${entity}.ts`), modelTs(cfg)],
        [join(repository, `${entity}.repository.ts`), repositoryTs(cfg)],
        [
          join(repository, `${entity}.mongo.repository.ts`),
          mongoRepositoryTs(cfg),
        ],
        [
          join(repository, `${entity}.memory.repository.ts`),
          memoryRepositoryTs(cfg),
        ],
        [join(action, 'create.controller.ts'), controllerTs(cfg)],
        [join(action, 'create.use-case.ts'), useCaseTs(cfg)],
        [join(action, 'create.unit.spec.ts'), useCaseUnitSpecTs(cfg)],
        [join(action, 'create.e2e.spec.ts'), useCaseE2eSpecTs(cfg)],
      )
    }

    // collision check
    const collisions = files
      .filter(([p]) => existsSync(p))
      .map(([p]) => relative(ROOT, p))
    if (collisions.length && !force) {
      fail(
        `Já existem arquivos (use --force para sobrescrever):\n  ${collisions.join('\n  ')}`,
      )
    }

    // writes; the backend `.ts` goes through the backend's Prettier, because the
    // line breaks depend on the length of the names derived from the id.
    const prettierOptions = await resolveConfig(
      join(REPOSITORY_ROOT, 'backend', 'app', 'index.ts'),
    )
    for (const [p, raw] of files) {
      let content = raw
      if (p.startsWith(beDir) && p.endsWith('.ts')) {
        content = await format(raw, { ...prettierOptions, filepath: p })
      }
      await mkdir(dirname(p), { recursive: true })
      await writeFile(p, content, 'utf-8')
      writeOut(c.green(`  + ${relative(ROOT, p)}`))
    }

    // ── summary + reminders ──
    writeOut('')
    writeOut(
      c.bold(c.green(`✔ Extensão "${id}" (${TYPES[type].enum}) criada.`)),
    )
    writeOut('')
    writeOut(c.bold('Próximos passos:'))

    let step = 1
    const next = (text) => writeOut(`  ${step++}. ${text}`)

    // First on purpose: without regenerating, the `SCHEMAS` key the controller
    // cites does not exist, and the route comes up without validation or documentation.
    if (hasBackend) {
      next(
        `${c.yellow('cd backend && pnpm openapi:generate')} → cria a entrada da rota no registro`,
      )
      next(
        `${c.yellow('cd backend && pnpm authz:check --write')} → registra a guarda da rota nova no baseline`,
      )
    }

    next('Restart do backend → confira o log do loader')

    if (pkg !== 'core') {
      next(
        `${c.yellow('/extensions')} (MASTER) → ativar (pacote "${pkg}" começa desativado)`,
      )
    } else {
      next('Pacote core já vem ativado no primeiro boot')
    }

    if (type === 'plugin') {
      next(`Abrir uma tabela → o slot "${slots[0]}" renderiza o plugin`)
    } else if (type === 'module') {
      next(`Acessar /e/${pkg}/${id}`)
    } else {
      next(`Sidebar Ferramentas → /tools/${pkg}/${id}`)
    }
    writeOut('')
  } finally {
    rl?.close()
  }
}

main().catch((err) => {
  writeErr(c.red(err?.stack || String(err)))
  exit(1)
})
