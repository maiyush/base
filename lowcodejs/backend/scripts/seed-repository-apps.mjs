#!/usr/bin/env node
/**
 * Publishes the example apps to the catalog of a LowCodeJS installation.
 *
 * For each definition in `backend/scripts/repository-apps/*.json`, the script creates the
 * app's tables, **exports them through the real exporter** (`POST
 * /tools/export-table`), deletes the drafts, uploads the JSON and creates the row in the
 * `Apps` table. The published package comes out of the exporter on purpose: writing an
 * `ExportResult` by hand breaks silently on the first format change.
 *
 * The `Apps` table must exist beforehand, in the **default workspace** — see
 * the comment in `backend/app/extensions/core/modules/repository/` and the remodel
 * `database/remodels/create-repository-apps-table.ts`.
 *
 * **Everything in a single workspace**: drafts, package and row in `Apps`. Whoever serves the
 * catalog is `GET /e/core/repository/catalog`, which enters the default workspace on
 * its own. Before, the publication went to the installation plane, because the
 * catalog was read through the row route without `x-workspace` — and there the populate of the
 * `arquivo` field did not reach the attachment (`Storage` is a scoped model), which
 * left the catalog silently empty.
 *
 *   LOWCODEJS_PASSWORD=*** node backend/scripts/seed-repository-apps.mjs \
 *     --url http://localhost:3000 --email master@exemplo.com
 */

import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  categoryTree,
  draftTableName,
  dropdownOptions,
  LAYOUT_ROLES,
  resolveFormat,
  rowValue,
  stripCreators,
  TABLE_NAME_MAX,
} from './repository-apps.shared.mjs'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text) {
  process.stdout.write(`${text}\n`)
}

function writeErr(text) {
  process.stderr.write(`${text}\n`)
}

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFINITIONS_DIR = join(HERE, 'repository-apps')

const USAGE = `
Uso:
  LOWCODEJS_PASSWORD=<senha> node backend/scripts/seed-repository-apps.mjs --url <url> --email <email> [opções]

Opções:
  --url         Base da API (ex.: http://localhost:3000)            [obrigatório]
  --email       E-mail de um usuário MASTER                          [obrigatório]
  --password    Senha desse usuário (obsoleto: aparece no ps e no histórico do
                shell; use a variável LOWCODEJS_PASSWORD)
  --apps-slug   Slug da tabela do catálogo                           [padrão: apps]
  --workspace   Ambiente onde publicar                [padrão: o ambiente padrão]
  --origin      Endereço do site (app), o da allowlist do CORS. Sem ele a API
                recusa com 403 a escrita feita com cookie de sessão (CSRF)
  --only        Publica só os apps citados, por id, separados por vírgula
  --help        Mostra esta ajuda

O script NÃO é idempotente: rodar duas vezes cria duas linhas em Apps. A linha
repetida se apaga pela própria interface.
`.trim()

// ── argumentos ────────────────────────────────────────────────────────────

const KNOWN_FLAGS = new Set([
  'url',
  'email',
  'password',
  'apps-slug',
  'workspace',
  'origin',
  'only',
  'help',
])

/**
 * Accepts `--key value` **and** `--key=value`.
 *
 * Only the first form existed, so `--only=crm,intranet` became the key
 * `only=crm,intranet` with the value `undefined`: the filter did not apply, the script
 * tried every app and failed on a collision of an app that was not even the requested one.
 * An unknown key also went through silently — now it aborts saying which ones exist.
 */
function parseArgs(argv) {
  const args = {}

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) continue

    let key = token.slice(2)
    let value = null

    const equals = key.indexOf('=')
    if (equals !== -1) {
      value = key.slice(equals + 1)
      key = key.slice(0, equals)
    }

    if (!KNOWN_FLAGS.has(key)) {
      writeErr(
        `Opção desconhecida: --${key}\n` +
          `Aceitas: ${[...KNOWN_FLAGS].map((flag) => `--${flag}`).join(', ')}`,
      )
      process.exit(1)
    }

    if (key === 'help') {
      args.help = true
      continue
    }

    if (value !== null) {
      args[key] = value
      continue
    }

    args[key] = argv[index + 1]
    index += 1
  }

  return args
}

// ── HTTP client with a cookie jar ─────────────────────────────────────────

/**
 * Node's `fetch` does not keep cookies, and sign-in answers 200 **without a body** —
 * the whole session lives in the `Set-Cookie`s. Keeping and resending them is the minimum.
 */
class Client {
  constructor(baseUrl, origin = null) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.origin = origin
    this.cookies = new Map()
    this.workspace = null
  }

  headers(extra = {}) {
    const headers = { accept: 'application/json', ...extra }
    // A write with a session cookie and without an allowlisted `Origin` gets a 403 from the
    // API's CSRF barrier (`csrf-origin-hook`).
    if (this.origin) headers.origin = this.origin
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies]
        .map(([name, value]) => `${name}=${value}`)
        .join('; ')
    }
    if (this.workspace) headers['x-workspace'] = this.workspace
    return headers
  }

  absorb(response) {
    for (const raw of response.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(';')
      const separator = pair.indexOf('=')
      if (separator === -1) continue
      this.cookies.set(
        pair.slice(0, separator).trim(),
        pair.slice(separator + 1).trim(),
      )
    }
  }

  async request(method, path, body) {
    const init = { method, headers: this.headers() }

    if (body !== undefined) {
      init.headers['content-type'] = 'application/json'
      init.body = JSON.stringify(body)
    }

    const response = await fetch(`${this.baseUrl}${path}`, init)
    this.absorb(response)

    const text = await response.text()
    let parsed = null
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = text
      }
    }

    if (!response.ok) {
      const detail = JSON.stringify(parsed)
      throw new Error(`${method} ${path} → ${response.status}: ${detail}`)
    }

    return parsed
  }

  get(path) {
    return this.request('GET', path)
  }
  post(path, body) {
    return this.request('POST', path, body)
  }
  put(path, body) {
    return this.request('PUT', path, body)
  }
  patch(path, body) {
    return this.request('PATCH', path, body)
  }
  del(path) {
    return this.request('DELETE', path)
  }
}

// ── upload in 3 steps ─────────────────────────────────────────────────────

/**
 * There is no `POST /storage` that receives a binary: the upload is metadata, PUT to the
 * presigned URLs and `complete` with the ETags. An app package fits in a single
 * part, but the loop below does not assume that.
 */
async function uploadJson(client, fileName, payload) {
  const bytes = Buffer.from(JSON.stringify(payload, null, 2), 'utf8')

  const created = await client.post('/files', {
    fileName,
    mimeType: 'application/json',
    size: bytes.byteLength,
  })

  const parts = []
  for (const part of created.parts) {
    const start = (part.partNumber - 1) * created.partSize
    const chunk = bytes.subarray(start, start + created.partSize)

    // Local storage returns the part URL relative to the API; S3, absolute.
    const response = await fetch(new URL(part.url, `${client.baseUrl}/`), {
      method: 'PUT',
      headers: {
        // What the URL signed (the type, on S3) is sent back unchanged.
        ...client.headers(part.headers),
        'content-length': String(chunk.byteLength),
      },
      body: chunk,
    })

    if (!response.ok) {
      const detail = await response.text()
      throw new Error(
        `PUT parte ${part.partNumber} → ${response.status}: ${detail}`,
      )
    }

    const eTag = response.headers.get('etag')
    if (!eTag) throw new Error(`Parte ${part.partNumber} não devolveu ETag`)
    parts.push({ partNumber: part.partNumber, eTag: eTag.replaceAll('"', '') })
  }

  const completed = await client.post(`/files/${created.file._id}/complete`, {
    parts,
  })

  return completed.file?._id ?? created.file._id
}

// ── creation of the draft tables ──────────────────────────────────────────

function fieldBody(definition) {
  const body = {
    name: definition.name,
    type: definition.type,
    required: definition.required === true,
  }

  if (definition.format) body.format = resolveFormat(definition.format)
  if (definition.multiple === true) body.multiple = true
  if (definition.type === 'DROPDOWN') {
    body.dropdown = dropdownOptions(definition.options ?? [])
  }
  if (definition.type === 'CATEGORY') {
    body.category = categoryTree(definition.categories ?? [])
  }

  return body
}

/**
 * Two passes on purpose: a RELATIONSHIP field references the `_id` of the
 * target table **and** that of the field that serves as the label, and neither exists
 * while the simple fields pass has not finished.
 */
async function createDraft(client, app, createdSoFar) {
  const tables = new Map()

  for (const table of app.tables) {
    const name = draftTableName(app, table)
    let created = null

    // KANBAN, GANTT and FORUM are not a `style` one picks: the view
    // selector only offers them when the table has the exact **shape** that
    // `getAllowedTableStyles` looks for -- a FIELD_GROUP `tarefas` with
    // `titulo`+`realizado`, a `comentarios` group, a DROPDOWN `lista`
    // (`frontend/src/lib/table-style.ts`). Building that field by field here would be
    // rewriting `core/tools/clone-table/templates/`, so the definition declares
    // `template` and the built-in tool does the work.
    if (table.template) {
      const cloned = await client.post('/tools/clone-table', {
        baseTableId: table.template,
        name,
      })
      // `clone-table` answers `{ tableId, slug, fieldIdMap }`, and not the
      // table document `POST /tables` returns.
      created = { _id: cloned.tableId, slug: cloned.slug }
      writeOut(`    tabela ${name} (${created.slug}) via ${table.template}`)
    }

    if (!created) {
      const body = { name }
      // `POST /tables` already accepts `style`, so the styles without a shape
      // prerequisite (LIST, GALLERY, DOCUMENT, CARD, MOSAIC, CALENDAR) do not need
      // a PUT afterwards.
      if (table.style) body.style = table.style
      created = await client.post('/tables', body)
      writeOut(`    tabela ${name} (${created.slug})`)
    }

    tables.set(table.name, {
      ...created,
      labelField: null,
      fieldsByName: null,
    })
    // Registered as soon as it exists, and not at the end: if the fields pass fails,
    // the caller needs to know what to delete.
    createdSoFar.push({ ...created })
  }

  for (const table of app.tables) {
    const entry = tables.get(table.name)

    // A new table **already comes with fields**: the 7 native ones (ID, Criador, Criado em,
    // Modificado em, Modificado por, Status, Enviado para lixeira em) plus a
    // `Nome`, created by `TableCreateUseCase`. Creating on top of one of them
    // returns `409 FIELD_ALREADY_EXIST` — the slug comes from the name, and the name is the
    // same —, so a declared field that already exists is **reused**.
    const detail = await client.get(`/tables/${entry.slug}`)
    const existingByName = new Map()
    for (const field of detail?.fields ?? []) {
      if (typeof field?.name === 'string') existingByName.set(field.name, field)
    }

    // The `Nome` that `TableCreateUseCase` creates in every new table is
    // `required: true`. While the definition declared its own `Nome`, it
    // was reused and nobody noticed. But a table whose natural label is
    // "Razão social" ended up with **two** required fields — the native `Nome`,
    // which nobody fills and which blocks saving the row, next to the real
    // label.
    //
    // So instead of requiring every definition to start with a field called
    // `Nome`, the native `Nome` is **renamed** to the first declared field. The
    // slug follows the name on update (`update.use-case.ts`), and the table ends up
    // with a single field.
    //
    // When the definition **declares** a `Nome` field, there is nothing to rename: the
    // usual reuse path already solves it, and renaming there would make the
    // declared `Nome` land on top of a field that just became something else.
    const declaresNameField = (table.fields ?? []).some(
      (field) => field.name === 'Nome',
    )

    let spareName = null
    if (!table.template && !declaresNameField && existingByName.has('Nome')) {
      spareName = 'Nome'
    }

    for (const field of table.fields ?? []) {
      if (field.type === 'RELATIONSHIP') continue

      let created = existingByName.get(field.name)
      if (created) {
        writeOut(`      campo ${field.name}: já existe, reaproveitando`)
        if (field.name === spareName) spareName = null
      }

      if (!created && spareName) {
        created = await client.put(
          `/tables/${entry.slug}/fields/${existingByName.get(spareName)._id}`,
          { ...fieldBody(field), trashed: false },
        )
        writeOut(`      campo ${field.name}: renomeado de ${spareName}`)
        // The map predates the rename: leaving the old key would make a field
        // declared further below "reuse" what just became something else.
        existingByName.delete(spareName)
        spareName = null
      }

      if (!created) {
        created = await client.post(
          `/tables/${entry.slug}/fields`,
          fieldBody(field),
        )
      }

      if (!entry.labelField) entry.labelField = created
    }

    // A table coming from `template` may declare no field of its own at all, and then the
    // loop above elected no label. Without a label, every RELATIONSHIP pointing
    // to it dies on the next pass. The template's first non-native and
    // non-relationship field is the right label (`Titulo`, in Kanban).
    if (!entry.labelField) {
      entry.labelField = (detail?.fields ?? []).find(
        (field) =>
          field?.native !== true &&
          field?.type !== 'RELATIONSHIP' &&
          field?.type !== 'FIELD_GROUP',
      )
    }

    if (!entry.labelField) {
      throw new Error(`A tabela ${table.name} ficou sem campo de rótulo`)
    }
  }

  for (const table of app.tables) {
    const entry = tables.get(table.name)

    for (const field of table.fields ?? []) {
      if (field.type !== 'RELATIONSHIP') continue

      const target = tables.get(field.table)
      if (!target) throw new Error(`Tabela alvo desconhecida: ${field.table}`)
      if (!target.labelField) {
        throw new Error(`A tabela ${field.table} não tem campo de rótulo`)
      }

      await client.post(`/tables/${entry.slug}/fields`, {
        ...fieldBody(field),
        relationship: {
          table: { _id: target._id, slug: target.slug },
          field: { _id: target.labelField._id, slug: target.labelField.slug },
          order: 'asc',
        },
      })
    }
  }

  // Final read pass: **the server is the one that decides the slug**. The
  // `SlugService` disambiguates a collision with a suffix (`-2`, `-3`), so deriving the
  // slug from the name here is right almost always and silently wrong precisely on the tables
  // with two similarly named fields. The example rows and `layoutFields`
  // are keyed by slug, so both read from here.
  for (const table of app.tables) {
    const entry = tables.get(table.name)
    const detail = await client.get(`/tables/${entry.slug}`)

    entry.definitionName = table.name
    entry.detail = detail
    entry.fieldsByName = new Map()
    for (const field of detail?.fields ?? []) {
      if (typeof field?.name === 'string') {
        entry.fieldsByName.set(field.name, field)
      }
    }
  }

  return [...tables.values()]
}

/**
 * The table sort, in the format the `PUT` accepts.
 *
 * The model declares `order.field` and `order.direction` with a `null` default
 * (`table.model.ts`), so a table without a sort does **not** return
 * `order: null` -- it returns `{ field: null, direction: null }`. That is an object,
 * the validator's `.nullable()` does not reach it, and `z.object` starts requiring
 * both keys: `400 INVALID_PAYLOAD_FORMAT` with "Informe o campo".
 *
 * Returning what the server sent only works when the sort really
 * exists; otherwise, what it expects back is `null`.
 */
function tableOrder(order) {
  if (order?.field && order?.direction) {
    return { field: order.field, direction: order.direction }
  }
  return null
}

/**
 * `layoutFields` -- what only exists after the fields.
 *
 * It is a `PUT` and not part of `POST /tables` because `layoutFields` references a
 * field `_id`. `WorkspaceTableUpdateValidator` does **not** have the fields as
 * optional, so the body goes whole, rebuilt from what the server already
 * has -- sending only what changed would erase the rest. `methods` goes into the body for the
 * same reason, always with what the server already had.
 *
 * The definitions do **not** declare `metodos`, and declaring them is useless: the published
 * package comes out of the exporter, which zeroes the three hooks
 * (`export-table.use-case.ts`), and the importer on the other side zeroes them again
 * (`import-table.use-case.ts`). A script written here would only run on the draft
 * tables, which this very script deletes after exporting.
 */
async function applySettings(client, app, tables) {
  const byName = new Map(tables.map((entry) => [entry.definitionName, entry]))

  for (const table of app.tables) {
    // A table with `template` also goes in when it declares `style`: the
    // `clone-table` writes the template's style (KANBAN), and a definition that
    // asks for GANTT would end up with the wrong style without anything complaining.
    const adjustsStyle = Boolean(table.template && table.style)
    if (!table.layout && !adjustsStyle) continue

    const entry = byName.get(table.name)
    const current = entry.detail ?? (await client.get(`/tables/${entry.slug}`))

    // Passed through as is: the `PUT` requires the whole body, and the catalog does not
    // install code.
    const methods = {
      beforeSave: { code: current?.methods?.beforeSave?.code ?? null },
      afterSave: { code: current?.methods?.afterSave?.code ?? null },
      onLoad: { code: current?.methods?.onLoad?.code ?? null },
    }

    // Only the nine known roles, and not a spread of what came from the server: the
    // validator's `tableLayoutFields()` is a closed object, and an extra key
    // coming from the document would bring the PUT down.
    const layoutFields = {}
    for (const role of LAYOUT_ROLES) {
      layoutFields[role] = current?.layoutFields?.[role] ?? null
    }

    // `layoutFields` keeps a **field `_id`**, and the definition names the field.
    // `resolveLayoutField` in the frontend reads by id.
    for (const [role, fieldName] of Object.entries(table.layout ?? {})) {
      const field = entry.fieldsByName.get(fieldName)
      if (!field) {
        throw new Error(
          `layout.${role} de ${table.name} aponta para o campo inexistente "${fieldName}"`,
        )
      }
      layoutFields[role] = String(field._id)
    }

    await client.put(`/tables/${entry.slug}`, {
      name: current.name,
      description: current.description ?? null,
      logo: current.logo ?? null,
      style: table.style ?? current.style,
      fieldOrderList: current.fieldOrderList ?? [],
      fieldOrderForm: current.fieldOrderForm ?? [],
      fieldOrderFilter: current.fieldOrderFilter ?? [],
      fieldOrderDetail: current.fieldOrderDetail ?? [],
      methods,
      order: tableOrder(current.order),
      layoutFields,
    })

    writeOut(`    ajustes em ${table.name}`)
  }
}

/**
 * Example rows, in the order the definition declares the tables.
 *
 * The order matters: a RELATIONSHIP only resolves to a row that **already exists**,
 * so the referenced table must come before the one that references it. The validator
 * enforces that offline, so the error does not show up in the middle of a publication.
 *
 * FILE and USER are left out on purpose: the exporter does not carry a FILE field
 * (`tables-import-export`), and filling USER would write the user who
 * published inside the package everybody installs.
 */
async function seedRows(client, app, tables) {
  const byName = new Map(tables.map((entry) => [entry.definitionName, entry]))
  const rowIdsByTable = new Map()
  let total = 0

  for (const table of app.tables) {
    const rows = table.rows ?? []
    if (rows.length === 0) continue

    const entry = byName.get(table.name)
    const labels = new Map()
    rowIdsByTable.set(entry.slug, labels)

    for (const row of rows) {
      const payload = {}

      for (const [fieldName, value] of Object.entries(row)) {
        const field = entry.fieldsByName.get(fieldName)
        if (!field) {
          throw new Error(
            `${table.name}: a linha usa o campo "${fieldName}", que não existe`,
          )
        }
        if (field.type === 'FILE' || field.type === 'USER') continue

        payload[field.slug] = rowValue(field, value, rowIdsByTable)
      }

      const created = await client.post(`/tables/${entry.slug}/rows`, payload)

      // Kept by the label: it is by it that a RELATIONSHIP of another table
      // points to this row.
      const label = row[entry.labelField.name]
      if (label !== undefined) labels.set(String(label), String(created._id))
      total += 1
    }
  }

  if (total > 0) writeOut(`    ${total} linha(s) de exemplo`)
  return total
}

/**
 * Drafts that survived `dropDraft`, accumulated across the whole run.
 *
 * The per-table warning has always existed, but it gets lost in the middle of the log: a
 * publication of the 53 apps emits thousands of lines, and a leftover nobody reads is
 * a leftover that stays in the workspace. It already happened — the central piled up 13 tables from
 * old runs that failed midway, and nobody noticed until someone opened
 * `/tables` and counted.
 */
const survivors = []

async function dropDraft(client, tables) {
  // Reverse creation order: whoever references goes before whoever is referenced.
  for (const table of [...tables].reverse()) {
    try {
      // Permanent deletion only from the trash (409 TABLE_NOT_ARCHIVED otherwise).
      await client.patch(`/tables/${table.slug}/archive`)
      await client.del(`/tables/${table.slug}`)
    } catch (error) {
      writeErr(`    aviso: não apagou ${table.slug} — ${error.message}`)
      survivors.push({ slug: table.slug, motivo: error.message })
    }
  }
}

/** The balance the operator needs to see, and not a warning lost in the middle. */
function reportSurvivors() {
  if (survivors.length === 0) return

  writeErr(
    `\n${'='.repeat(60)}\n` +
      `ATENÇÃO: ${survivors.length} tabela(s) de rascunho ficaram no ambiente.\n` +
      'Elas não pertencem a nenhum app instalado — são sobra da publicação, e\n' +
      'vão colidir na próxima execução deste mesmo app. Apague em /tables:\n',
  )
  for (const item of survivors) {
    writeErr(`  - ${item.slug} (${item.motivo})`)
  }
  writeErr('='.repeat(60))
}

/**
 * The tools the publication uses must be **active in this workspace**.
 *
 * `ExtensionActiveMiddleware` answers **404** when the extension is off,
 * and `enabled` is per workspace (`extension-active-middleware.service.ts`). Without
 * this check the 404 shows up in the middle of the creation -- and with `clone-table` that
 * only happens on the first app that uses `template`, already with several draft
 * tables along the way.
 *
 * `core` is auto-enabled on the first boot, but the MASTER's disabling is
 * preserved: once off, it stays off.
 */
async function assertToolsActive(client, needsCloneTable) {
  const required = [['core', 'TOOL', 'tables-import-export']]
  if (needsCloneTable) required.push(['core', 'TOOL', 'clone-table'])

  const response = await client.get('/extensions/active')
  const list = response?.data ?? response ?? []

  const active = new Set()
  for (const item of list) {
    active.add(`${item?.pkg}/${item?.type}/${item?.extensionId}`)
  }

  const missing = required
    .map((parts) => parts.join('/'))
    .filter((key) => !active.has(key))

  if (missing.length > 0) {
    throw new Error(
      `Extensão desligada neste ambiente:\n` +
        missing.map((key) => `  - ${key}`).join('\n') +
        '\n\nLigue em /extensions e rode de novo. `clone-table` só é exigida\n' +
        'quando alguma definição usa `template`.',
    )
  }
}

/**
 * Table names the workspace already uses.
 *
 * `POST /tables` refuses by **name** (409 `TABLE_ALREADY_EXISTS`, with the error on the
 * `name` field), and the drafts are born with the app's real name — so any
 * table of yours with the same name brings the publication down. Without this check the failure
 * happened in the middle of the creation and left an orphan draft in the workspace.
 */
async function existingTableNames(client) {
  const names = new Set()
  let page = 1

  for (;;) {
    const response = await client.get(
      `/tables/paginated?page=${page}&perPage=100`,
    )
    for (const table of response?.data ?? []) {
      if (typeof table?.name === 'string') names.add(table.name)
    }

    const lastPage = response?.meta?.lastPage ?? 1
    if (page >= lastPage) break
    page += 1
  }

  return names
}

// ── publication ───────────────────────────────────────────────────────────

async function publish(client, appsSlug, app, tables, authorId) {
  // `structure` carries only the design; `full` carries the rows along. Asking for `full`
  // on an app without any row only fattens the package with `data: { rows: [] }`.
  const hasRows = app.tables.some((table) => (table.rows ?? []).length > 0)
  let exportType = 'structure'
  if (hasRows) exportType = 'full'

  const pkg = await client.post('/tools/export-table', {
    slugs: tables.map((table) => table.slug),
    exportType,
    acknowledgeMissingRelationships: true,
  })

  await dropDraft(client, tables)

  stripCreators(pkg)

  const fileId = await uploadJson(client, `${app.id}.json`, pkg)

  // The keys are the field slugs of the central's `Apps` table
  // (`create-repository-apps-table.ts`), and not the definition format.
  await client.post(`/tables/${appsSlug}/rows`, {
    nome: app.name,
    descricao: app.description,
    categoria: app.category,
    versao: app.version,
    tabelas: app.tables.map((table) => table.name).join(', '),
    arquivo: [fileId],
    // Without `status` on purpose. `status` is the slug of a **native** field
    // (`FIELD_TYPE.STATUS`, `draft`/`published`), so a DROPDOWN with that
    // name never became a field and the `status: ['aprovado']` that was here
    // was silently dropped -- see `repository-catalog.use-case.ts`.
    autor: [authorId],
  })
}

// ── entrada ───────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2))
  // The MASTER password comes from the environment: in argv it stays in the host's `ps` and in
  // `/proc/<pid>/cmdline` for the whole run, and in the shell history, the same
  // reason as `scripts/backup.sh` (SCAN-F80). `--password` is still accepted, with a
  // warning, so as not to break whoever already calls it.
  const password = process.env.LOWCODEJS_PASSWORD || args.password
  if (args.password) {
    writeErr(
      'Aviso: --password fica visível no ps e no histórico do shell; prefira LOWCODEJS_PASSWORD.',
    )
  }

  if (args.help || !args.url || !args.email || !password) {
    writeOut(USAGE)
    process.exit(args.help ? 0 : 1)
  }

  const appsSlug = args['apps-slug'] ?? 'apps'
  const client = new Client(args.url, args.origin ?? null)

  await client.post('/authentication/sign-in', {
    email: args.email,
    password,
  })
  writeOut(`Autenticado como ${args.email}`)

  // A single workspace for everything: the drafts, the package and the row in `Apps`.
  // Creating a table is a domain operation, and the domain lives in a workspace since the
  // installation became the default workspace; and `Apps` lives in the **default workspace**,
  // which is where `GET /e/core/repository/catalog` enters to publish.
  //
  // Before, the package and the row went to the installation plane, because the catalog
  // was read through the row route without `x-workspace`. That no longer holds: with the
  // read happening inside the workspace, the populate of `arquivo` reaches the
  // attachment — and it was precisely that populate the installation plane did not
  // reach, leaving the catalog silently empty.
  let workspaceSlug = args.workspace
  if (!workspaceSlug) {
    const workspaces = await client.get('/workspaces')
    const list = workspaces?.data ?? workspaces ?? []
    const fallback = list[0]
    const preferred = list.find((item) => item.isDefault)
    workspaceSlug = (preferred ?? fallback)?.slug
  }
  if (!workspaceSlug) throw new Error('Nenhum ambiente encontrado')
  client.workspace = workspaceSlug
  writeOut(`Ambiente: ${workspaceSlug}`)

  const profile = await client.get('/profile')
  const authorId = profile?._id ?? profile?.user?._id
  if (!authorId) throw new Error('Não foi possível resolver o autor')

  const files = (await readdir(DEFINITIONS_DIR))
    .filter((name) => name.endsWith('.json'))
    .sort()

  let only = null
  if (args.only) only = new Set(args.only.split(',').map((id) => id.trim()))

  const selected = []
  for (const file of files) {
    const app = JSON.parse(await readFile(join(DEFINITIONS_DIR, file), 'utf8'))
    if (only && !only.has(app.id)) continue
    selected.push(app)
  }

  // A check before any write: the draft is born with the app's real name,
  // and a table of yours with the same name makes `POST /tables` return 409 in the middle of the
  // creation — leaving the previous tables orphaned in the workspace.
  // The server limits the table name to 40 characters. Checking here avoids a
  // 400 in the middle of the creation, which would leave the app's previous tables behind.
  const tooLong = []
  for (const app of selected) {
    for (const table of app.tables) {
      const name = draftTableName(app, table)
      if (name.length > TABLE_NAME_MAX) {
        tooLong.push(`${app.id}: "${name}" (${name.length})`)
      }
    }
  }

  if (tooLong.length > 0) {
    throw new Error(
      `Nome de tabela acima de ${TABLE_NAME_MAX} caracteres:\n` +
        tooLong.map((line) => `  - ${line}`).join('\n') +
        '\n\nEncurte o campo `prefix` na definição do app.',
    )
  }

  await assertToolsActive(
    client,
    selected.some((app) => app.tables.some((table) => Boolean(table.template))),
  )

  const taken = await existingTableNames(client)
  const conflicts = []
  for (const app of selected) {
    for (const table of app.tables) {
      const name = draftTableName(app, table)
      if (taken.has(name)) conflicts.push(`"${name}"`)
    }
  }

  if (conflicts.length > 0) {
    throw new Error(
      `O ambiente "${workspaceSlug}" já tem tabela com estes nomes:\n` +
        conflicts.map((line) => `  - ${line}`).join('\n') +
        '\n\nComo o nome já vem prefixado pelo app, isto normalmente significa\n' +
        'publicação anterior que ficou pela metade. Apague essas tabelas em\n' +
        '/tables e rode de novo, ou use --only para pular o app.',
    )
  }

  for (const app of selected) {
    writeOut(`\n${app.name}`)
    const created = []
    try {
      const tables = await createDraft(client, app, created)
      await applySettings(client, app, tables)
      await seedRows(client, app, tables)
      await publish(client, appsSlug, app, tables, authorId)
    } catch (error) {
      // `publish` already deletes the drafts on the happy path; here is the failure
      // path, which used to leave a half-built table in the workspace. `dropDraft`
      // tolerates errors, so deleting again what is already gone is harmless.
      if (created.length > 0) {
        writeErr(`    falhou — apagando ${created.length} rascunho(s)`)
        await dropDraft(client, created)
      }
      throw error
    }
    writeOut(`    publicado em ${appsSlug}`)
  }

  writeOut('\nPronto.')
  reportSurvivors()
}

try {
  await main()
} catch (error) {
  writeErr(`\nFalhou: ${error.message}`)
  reportSurvivors()
  process.exit(1)
}
