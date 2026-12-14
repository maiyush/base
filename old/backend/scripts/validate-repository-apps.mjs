#!/usr/bin/env node
/**
 * Checks the app definitions of `backend/scripts/repository-apps/` **without network**.
 *
 * It exists because `seed-repository-apps.mjs` only finds a definition error in the
 * middle of a publication against a live API — and by then the damage is done:
 * draft tables created, the failure midway, and the workspace with leftovers. With
 * dozens of files that stops being a hypothesis.
 *
 * What it enforces is what the server would enforce, plus what the **frontend** enforces:
 * `getAllowedTableStyles` (`frontend/src/lib/table-style.ts`) only offers a
 * style when the table has its exact shape, so declaring
 * `style: "CALENDAR"` on a table without `data-inicio` publishes an app whose
 * calendar the user can never open. That is not an API error — nothing
 * fails — and that is why it must be enforced here.
 *
 *   node backend/scripts/validate-repository-apps.mjs
 *   node backend/scripts/validate-repository-apps.mjs --check-enums
 *   node backend/scripts/validate-repository-apps.mjs --self-check
 */

import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { strict as assert } from 'node:assert'

import {
  BUILTIN_TEMPLATES,
  categoryTree,
  draftTableName,
  dropdownOptions,
  FIELD_TYPES,
  FIELDS_PER_TABLE_MAX,
  FORMAT_KEY_TO_VALUE,
  FORMAT_SHAPE,
  FORMATS_BY_TYPE,
  LAYOUT_ROLES,
  RESERVED_SLUGS,
  slugify,
  TABLE_NAME_MAX,
  TABLE_NAME_PATTERN,
  resolveFormat,
  rowValue,
  stripCreators,
  TABLE_STYLES,
  TEMPLATE_FIELDS,
  TEMPLATE_STYLE,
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
/** The enums copied in `repository-apps.shared.mjs` live in the `shared/` package. */
const ENUM_SOURCES = ['field-type.ts', 'field-format.ts'].map((file) =>
  join(HERE, '..', '..', 'shared', 'src', 'enums', file),
)

/** Styles that require the shape of a built-in template, and not loose fields. */
const TEMPLATE_ONLY_STYLES = new Set(['KANBAN', 'GANTT', 'FORUM'])

// ── problem collector ─────────────────────────────────────────────────────

class Report {
  constructor() {
    this.problems = []
  }

  add(where, message) {
    this.problems.push({ where, message })
  }

  get ok() {
    return this.problems.length === 0
  }
}

// ── per-field rules ───────────────────────────────────────────────────────

function checkField(report, where, field, seenSlugs) {
  const at = `${where} › campo "${field.name ?? '(sem nome)'}"`

  if (typeof field.name !== 'string' || field.name.trim() === '') {
    report.add(at, 'campo sem `name`')
    return
  }

  if (!FIELD_TYPES.includes(field.type)) {
    report.add(at, `tipo desconhecido: ${JSON.stringify(field.type)}`)
    return
  }

  // The slug comes from the name, and the native fields already take theirs. Creating a `Status` field
  // returns no error: the native one keeps the slug and the declared field vanishes.
  const slug = slugify(field.name)
  if (RESERVED_SLUGS.has(slug)) {
    report.add(at, `o slug "${slug}" pertence a um campo nativo`)
  }
  if (seenSlugs.has(slug)) {
    report.add(at, `dois campos disputam o slug "${slug}"`)
  }
  seenSlugs.add(slug)

  if (field.format) {
    const allowed = FORMATS_BY_TYPE[field.type]
    if (!allowed) {
      report.add(at, `${field.type} não aceita \`format\``)
    }
    if (allowed && !allowed.includes(field.format)) {
      report.add(at, `formato inválido para ${field.type}: ${field.format}`)
    }
  }

  if (field.type === 'DROPDOWN') {
    const options = field.options ?? []
    if (options.length === 0) {
      report.add(at, 'DROPDOWN sem `options`')
    }

    // The server returns 409 on a repeated label, and the id comes from the label — two
    // labels that only differ by an accent collide on the id without colliding on the label.
    // The derivation comes from the same `dropdownOptions` the seed uses: rewriting it
    // here would make the validator approve exactly what the seed would reject.
    const ids = new Set()
    for (const option of dropdownOptions(options)) {
      if (ids.has(option.id)) {
        report.add(at, `duas opções geram o mesmo id "${option.id}"`)
      }
      ids.add(option.id)
    }
  }

  if (field.type === 'CATEGORY' && (field.categories ?? []).length === 0) {
    report.add(at, 'CATEGORY sem `categories`')
  }

  if (field.type === 'RELATIONSHIP' && typeof field.table !== 'string') {
    report.add(at, 'RELATIONSHIP sem `table`')
  }
}

// ── shape prerequisite of the styles ──────────────────────────────────────

/**
 * Ports the predicates of `frontend/src/lib/table-style.ts` to the definition.
 *
 * `getAllowedTableStyles` runs over the finished table; here it runs over what the
 * definition declares. Both readings agree because every table without `template` has
 * its TEXT_SHORT label declared — the seed renames the native `Nome` to it,
 * instead of adding a field.
 */
function checkStyle(report, where, table) {
  const style = table.style
  if (!style) return

  if (!TABLE_STYLES.includes(style)) {
    report.add(where, `estilo desconhecido: ${style}`)
    return
  }

  if (table.template) {
    const allowed = TEMPLATE_STYLE[table.template] ?? []
    if (!allowed.includes(style)) {
      report.add(
        where,
        `o modelo ${table.template} entrega ${allowed.join('/')}, não ${style}`,
      )
    }
    return
  }

  if (TEMPLATE_ONLY_STYLES.has(style)) {
    report.add(
      where,
      `${style} exige a forma de um FIELD_GROUP que a definição não sabe criar — ` +
        'declare `template: "KANBAN_TEMPLATE"` (ou FORUM_TEMPLATE) na tabela',
    )
    return
  }

  const types = new Set((table.fields ?? []).map((field) => field.type))
  const missing = []

  if (style === 'DOCUMENT') {
    if (!types.has('CATEGORY')) missing.push('um campo CATEGORY')
    if (!types.has('TEXT_LONG')) missing.push('um campo TEXT_LONG')
  }

  if (style === 'CARD' || style === 'MOSAIC') {
    if (!types.has('FILE')) missing.push('um campo FILE')
    if (!types.has('TEXT_LONG')) missing.push('um campo TEXT_LONG')
    if (!types.has('TEXT_SHORT')) missing.push('um campo TEXT_SHORT')
  }

  if (style === 'CALENDAR') {
    // Exact slugs: `isCalendarTemplate` looks by slug, not by type.
    const required = [
      ['titulo', 'TEXT_SHORT'],
      ['descricao', 'TEXT_LONG'],
      ['data-inicio', 'DATE'],
      ['data-termino', 'DATE'],
      ['cor', 'DROPDOWN'],
    ]

    for (const [slug, type] of required) {
      const field = (table.fields ?? []).find(
        (candidate) => slugify(candidate.name ?? '') === slug,
      )
      if (!field) {
        missing.push(`um campo de slug "${slug}" (${type})`)
        continue
      }
      if (field.type !== type) {
        missing.push(`"${slug}" precisa ser ${type}, e é ${field.type}`)
      }
    }
  }

  if (missing.length > 0) {
    report.add(
      where,
      `estilo ${style} exige ${missing.join(', ')} — ` +
        'sem isso o seletor de visualização não oferece o estilo',
    )
  }
}

// ── automations ───────────────────────────────────────────────────────────

/**
 * The catalog **does not install code**, and that is why `metodos` is not accepted here.
 *
 * The published package comes out of the exporter, which zeroes `onLoad`, `beforeSave` and
 * `afterSave` (`export-table.use-case.ts`), and the importer on the other side zeroes them
 * again (`import-table.use-case.ts`) -- because a package is JSON from any
 * source, and installing a script from it would be executing third-party code
 * on the server.
 *
 * So a `metodos` in the definition reaches nobody: it only runs on the draft
 * tables, which the seeder itself deletes after exporting. Before, this gate
 * compiled the code and scanned the calls, which gave exactly the opposite
 * impression. Refusing is what closes the matter -- whoever declares it
 * finds out now, and not after publishing an app whose automation never runs.
 */
function checkMethods(report, where, table) {
  if (!table.metodos) return

  report.add(
    where,
    '`metodos` nao e publicavel: o exportador e o importador zeram os tres ' +
      'ganchos, entao o script so rodaria no rascunho que este seeder apaga. ' +
      'Metodo de tabela se escreve pela UI, na instalacao que vai usa-lo',
  )
}

// ── example rows ──────────────────────────────────────────────────────────

function checkRows(report, where, table, tablesBefore) {
  const rows = table.rows ?? []
  if (rows.length === 0) return

  // In a table coming from `template`, the fields are the template's — the definition
  // does not declare them, so the check is against the known list.
  if (table.template) {
    const template = TEMPLATE_FIELDS[table.template]
    if (!template) {
      report.add(
        where,
        `não sei quais campos ${table.template} entrega, então não dá para ` +
          'conferir `rows` — descreva o template em TEMPLATE_FIELDS',
      )
      return
    }

    // The template delivers its fields, but the definition can add its own --
    // that is how the board stops being an island and starts pointing to the rest
    // of the app. The rows can use both sets.
    const known = new Set([
      ...template.fields,
      ...(table.fields ?? []).map((field) => field.name),
    ])
    for (const [index, row] of rows.entries()) {
      const at = `${where} › linha ${index + 1}`

      for (const [fieldName, value] of Object.entries(row)) {
        if (!known.has(fieldName)) {
          report.add(
            at,
            `"${fieldName}" não é campo de ${table.template} — ` +
              `disponíveis: ${template.fields.join(', ')}`,
          )
          continue
        }

        const options = template.dropdowns?.[fieldName]
        if (!options) continue

        const ids = new Set(dropdownOptions(options).map((option) => option.id))
        for (const label of [].concat(value)) {
          if (!ids.has(slugify(label))) {
            report.add(
              at,
              `"${fieldName}" não tem a opção "${label}" — ` +
                `o template traz ${options.join(', ')}`,
            )
          }
        }
      }
    }
    return
  }

  const byName = new Map(
    (table.fields ?? []).map((field) => [field.name, field]),
  )

  // A required field becomes `required` on the Mongoose path
  // (`schema-builder.service.ts`), so a row without it brings down
  // `POST /rows` in the middle of the publication — with the draft tables already created.
  // The label goes in here too: it inherits the `required` of the `Nome` it replaces.
  const requiredNames = (table.fields ?? [])
    .filter((field) => field.required === true)
    .map((field) => field.name)

  for (const [index, row] of rows.entries()) {
    const at = `${where} › linha ${index + 1}`

    for (const name of requiredNames) {
      const value = row[name]
      if (value === undefined || value === null || value === '') {
        report.add(at, `não preenche "${name}", que é obrigatório`)
      }
    }

    for (const [fieldName, value] of Object.entries(row)) {
      const field = byName.get(fieldName)
      if (!field) {
        report.add(at, `usa o campo "${fieldName}", que a tabela não declara`)
        continue
      }

      // The example value must fit the declared format — see FORMAT_SHAPE.
      const shape = FORMAT_SHAPE[field.format]
      if (shape && field.type !== 'RELATIONSHIP') {
        for (const item of [].concat(value)) {
          if (!shape.test(String(item))) {
            report.add(
              at,
              `"${fieldName}" é ${field.format} e o valor ${JSON.stringify(item)} ` +
                'não tem essa forma',
            )
          }
        }
      }

      if (field.type === 'DROPDOWN') {
        const ids = new Set(
          dropdownOptions(field.options ?? []).map((option) => option.id),
        )
        for (const label of [].concat(value)) {
          if (!ids.has(slugify(label))) {
            report.add(at, `"${fieldName}" não tem a opção "${label}"`)
          }
        }
      }

      if (field.type === 'RELATIONSHIP') {
        // The row only resolves to another one that **already exists**, and the seed creates the
        // rows in the order the definition declares the tables.
        const target = tablesBefore.get(field.table)
        if (!target) {
          report.add(
            at,
            `"${fieldName}" aponta para "${field.table}", que é declarada ` +
              'depois desta tabela — mova a tabela referenciada para cima',
          )
          continue
        }

        let labelName = TEMPLATE_FIELDS[target.template]?.label
        if (!labelName) {
          labelName = target.fields?.find(
            (candidate) => candidate.type !== 'RELATIONSHIP',
          )?.name
        }
        const known = new Set(
          (target.rows ?? []).map((targetRow) => String(targetRow[labelName])),
        )

        for (const label of [].concat(value)) {
          if (!known.has(String(label))) {
            report.add(
              at,
              `"${fieldName}" referencia "${label}", que nenhuma linha de ` +
                `"${field.table}" cria`,
            )
          }
        }
      }
    }
  }
}

// ── app inteiro ───────────────────────────────────────────────────────────

function checkApp(report, file, app) {
  const where = file

  for (const key of ['id', 'name', 'description', 'category', 'version']) {
    if (typeof app[key] !== 'string' || app[key].trim() === '') {
      report.add(where, `\`${key}\` ausente ou vazio`)
    }
  }

  if (app.id && `${app.id}.json` !== file) {
    report.add(where, `o \`id\` "${app.id}" não bate com o nome do arquivo`)
  }

  if (!Array.isArray(app.tables) || app.tables.length === 0) {
    report.add(where, 'app sem `tables`')
    return
  }

  const declared = new Map()
  const seenTableNames = new Set()

  for (const table of app.tables) {
    const at = `${where} › tabela "${table.name ?? '(sem nome)'}"`

    if (typeof table.name !== 'string' || table.name.trim() === '') {
      report.add(at, 'tabela sem `name`')
      continue
    }

    if (seenTableNames.has(table.name)) {
      report.add(at, 'duas tabelas com o mesmo nome')
    }
    seenTableNames.add(table.name)

    const draftName = draftTableName(app, table)
    if (draftName.length > TABLE_NAME_MAX) {
      report.add(
        at,
        `"${draftName}" tem ${draftName.length} caracteres (teto ${TABLE_NAME_MAX}) — ` +
          'encurte o `prefix` do app',
      )
    }
    if (!TABLE_NAME_PATTERN.test(draftName)) {
      report.add(at, `"${draftName}" tem caractere que o servidor recusa`)
    }

    if (table.template && !BUILTIN_TEMPLATES.includes(table.template)) {
      report.add(
        at,
        `modelo desconhecido: ${table.template} — ` +
          `use um de ${BUILTIN_TEMPLATES.join(', ')}`,
      )
    }

    const fields = table.fields ?? []
    if (fields.length > FIELDS_PER_TABLE_MAX) {
      report.add(at, `${fields.length} campos (teto ${FIELDS_PER_TABLE_MAX})`)
    }

    // Without `template`, the table label is the **first non-relationship field
    // declared** — it is the one the seed renames over the `Nome` every new table
    // gets, and it is the one every RELATIONSHIP of another table shows. With
    // `template`, the label comes from the template.
    //
    // There is no rule about its name. There used to be — "it must be called Nome" — and it
    // pushed onto the definition a problem that belonged to the seed: the native `Nome` is
    // `required: true`, so a table whose natural label is "Razão social"
    // ended up with two required fields, one of them impossible to fill
    // meaningfully. The seed renames; the definition writes what the business asks for.
    if (!table.template) {
      const first = fields.find((field) => field.type !== 'RELATIONSHIP')
      if (!first) {
        report.add(at, 'tabela sem nenhum campo que sirva de rótulo')
      }
      if (first && first.type !== 'TEXT_SHORT') {
        report.add(
          at,
          `o rótulo é o primeiro campo declarado ("${first.name}"), e ele ` +
            `precisa ser TEXT_SHORT — é ${first.type}`,
        )
      }
      if (first && first.required !== true) {
        report.add(
          at,
          `o rótulo "${first.name}" precisa ser \`required: true\` — ` +
            'o campo que ele substitui nasce obrigatório',
        )
      }
    }

    const seenSlugs = new Set()
    for (const field of fields) {
      checkField(report, at, field, seenSlugs)

      if (field.type === 'RELATIONSHIP' && field.table) {
        const known = app.tables.some((other) => other.name === field.table)
        if (!known) {
          report.add(
            `${at} › campo "${field.name}"`,
            `aponta para a tabela "${field.table}", que o app não declara`,
          )
        }
      }
    }

    for (const role of Object.keys(table.layout ?? {})) {
      if (!LAYOUT_ROLES.includes(role)) {
        report.add(at, `papel de layout desconhecido: ${role}`)
        continue
      }
      const fieldName = table.layout[role]
      const known = fields.some((field) => field.name === fieldName)
      if (!known && !table.template) {
        report.add(at, `layout.${role} aponta para "${fieldName}", inexistente`)
      }
    }

    checkStyle(report, at, table)
    checkMethods(report, at, table)
    checkRows(report, at, table, declared)

    declared.set(table.name, table)
  }
}

// ── drift of the copied enums ─────────────────────────────────────────────

/**
 * Rereads `shared/src/enums/` and compares it with the shared module's copy.
 *
 * The copy exists because these scripts are plain `.mjs` and the enum is TypeScript with
 * path aliases. A copy without an alarm rots: a new type in the backend would start
 * being refused here as "unknown", and the message would blame the definition.
 */
async function checkEnums(report) {
  let source = ''
  for (const file of ENUM_SOURCES) {
    try {
      source += await readFile(file, 'utf8')
    } catch {
      report.add('--check-enums', `não achei ${file}`)
      return
    }
  }

  const block = source.slice(
    source.indexOf('export const FIELD_TYPE = {'),
    source.indexOf('} as const', source.indexOf('export const FIELD_TYPE = {')),
  )

  const NATIVE = new Set([
    'CREATOR',
    'IDENTIFIER',
    'CREATED_AT',
    'UPDATED_AT',
    'UPDATER',
    'TRASHED_AT',
    'STATUS',
  ])

  const upstream = [...block.matchAll(/^\s{2}(\w+):/gm)]
    .map((match) => match[1])
    .filter((name) => !NATIVE.has(name))

  const missing = upstream.filter((type) => !FIELD_TYPES.includes(type))
  const extra = FIELD_TYPES.filter((type) => !upstream.includes(type))

  if (missing.length > 0) {
    report.add(
      '--check-enums',
      `FIELD_TYPE ganhou ${missing.join(', ')} — acrescente em ` +
        'backend/scripts/repository-apps.shared.mjs',
    )
  }

  // `FIELD_FORMAT` deserves the same check, and for a concrete reason: the
  // field creation route only accepts the **value**, and the definition writes the key.
  // A wrong key/value pair here would only show up as a 400 in the middle of a
  // publication, pointing to a field and not to the translation table.
  const formatBlock = source.slice(
    source.indexOf('export const FIELD_FORMAT = {'),
    source.indexOf(
      '} as const',
      source.indexOf('export const FIELD_FORMAT = {'),
    ),
  )

  for (const match of formatBlock.matchAll(/^\s{2}(\w+):\s*'([^']+)'/gm)) {
    const [, key, value] = match
    if (key === value) continue
    if (FORMAT_KEY_TO_VALUE[key] === value) continue
    report.add(
      '--check-enums',
      `FIELD_FORMAT.${key} vale "${value}", e FORMAT_KEY_TO_VALUE diz ` +
        `"${FORMAT_KEY_TO_VALUE[key] ?? '(ausente)'}"`,
    )
  }
  if (extra.length > 0) {
    report.add(
      '--check-enums',
      `FIELD_TYPES tem ${extra.join(', ')}, que sumiu de FIELD_TYPE`,
    )
  }
}

// ── self-check of the pure functions ──────────────────────────────────────

/**
 * The conversions of `repository-apps.shared.mjs` are not exercised by
 * any definition: they only run against a live API, in the middle of a
 * publication. This is the only place where an error in them shows up for free.
 */
function selfCheck() {
  assert.equal(slugify('Razão Social'), 'razao-social')
  assert.equal(slugify('  A/B — Teste  '), 'a-b-teste')
  assert.equal(
    draftTableName({ prefix: 'CRM' }, { name: 'Contatos' }),
    'CRM - Contatos',
  )
  // Without `prefix`, the app name stands in for it.
  assert.equal(
    draftTableName({ name: 'Intranet' }, { name: 'Documentos' }),
    'Intranet - Documentos',
  )

  assert.deepEqual(dropdownOptions(['Aberta']), [
    { id: 'aberta', label: 'Aberta' },
  ])
  assert.deepEqual(dropdownOptions([{ label: 'Alta', color: '#ef4444' }]), [
    { id: 'alta', label: 'Alta', color: '#ef4444' },
  ])

  assert.deepEqual(categoryTree([{ label: 'RH', children: ['Férias'] }]), [
    {
      id: 'rh',
      label: 'RH',
      children: [{ id: 'ferias', label: 'Férias', children: [] }],
    },
  ])

  // Text and date go raw; DROPDOWN and CATEGORY become an id; RELATIONSHIP becomes an _id.
  assert.equal(rowValue({ type: 'TEXT_SHORT' }, 'Olá', new Map()), 'Olá')
  assert.equal(rowValue({ type: 'TEXT_SHORT' }, 42, new Map()), '42')
  assert.equal(rowValue({ type: 'TEXT_SHORT' }, null, new Map()), null)
  // Without known options, the label slug is the best guess.
  assert.deepEqual(rowValue({ type: 'DROPDOWN' }, 'Em aberto', new Map()), [
    'em-aberto',
  ])
  assert.deepEqual(rowValue({ type: 'DROPDOWN' }, ['A', 'B'], new Map()), [
    'a',
    'b',
  ])

  // With options, the real id rules — the KANBAN_TEMPLATE case, whose `lista`
  // uses ids `todo`/`doing`/`done` under the labels "A Fazer"/"Fazendo"/"Feito".
  const listField = {
    type: 'DROPDOWN',
    dropdown: [
      { id: 'todo', label: 'A Fazer' },
      { id: 'doing', label: 'Fazendo' },
      { id: 'done', label: 'Feito' },
    ],
  }
  assert.deepEqual(rowValue(listField, 'A Fazer', new Map()), ['todo'])
  // Whoever already wrote the id keeps working.
  assert.deepEqual(rowValue(listField, 'done', new Map()), ['done'])

  // CATEGORY resolves through the tree, at any depth.
  const subjectField = {
    type: 'CATEGORY',
    category: [
      {
        id: 'produto',
        label: 'Produto',
        children: [
          { id: 'limites', label: 'Limitações conhecidas', children: [] },
        ],
      },
    ],
  }
  assert.deepEqual(rowValue(subjectField, 'Limitações conhecidas', new Map()), [
    'limites',
  ])

  const links = new Map([['contatos', new Map([['Ana', 'row-1']])]])
  const relationField = {
    type: 'RELATIONSHIP',
    relationship: { table: { slug: 'contatos' } },
  }
  assert.deepEqual(rowValue(relationField, 'Ana', links), ['row-1'])
  // A reference to a row nobody created must blow up, and not become null:
  // an empty relationship in the published package is indistinguishable from an intended one.
  assert.throws(
    () => rowValue(relationField, 'Bruno', links),
    /nenhuma linha anterior criou/,
  )

  // A date goes in ISO in the row payload, and the conversion is explicit: `new Date`
  // over "07/07/2026" returns July 7 by reading it as MM/DD, with no error.
  assert.equal(
    rowValue({ type: 'DATE' }, '14/03/1992', new Map()),
    '1992-03-14',
  )
  assert.equal(
    rowValue({ type: 'DATE' }, '20/06/2026 09:12:00', new Map()),
    '2026-06-20T09:12:00',
  )
  // Day <= 12 is where the American reading would go through silently.
  assert.equal(
    rowValue({ type: 'DATE' }, '07/07/2026', new Map()),
    '2026-07-07',
  )
  assert.equal(
    rowValue({ type: 'DATE' }, '05/12/2026', new Map()),
    '2026-12-05',
  )

  // The format translation: the definition writes the key, the API only accepts the value.
  assert.equal(resolveFormat('DD_MM_YYYY'), 'dd/MM/yyyy')
  assert.equal(resolveFormat('DD_MM_YYYY_HH_MM_SS'), 'dd/MM/yyyy HH:mm:ss')
  // A format that is not a date has a key equal to the value, and passes straight through.
  assert.equal(resolveFormat('EMAIL'), 'EMAIL')
  assert.equal(resolveFormat(null), null)

  // `stripCreators` removes the creator and **keeps** `_originalId`, which is how the
  // importer's Phase D finds the row again to remap the relationship.
  const pkg = {
    tables: [
      {
        data: {
          rows: [
            {
              _originalId: 'r1',
              _originalCreator: 'u1',
              nome: 'Ana',
              tarefas: [{ _originalId: 's1', _originalCreator: 'u1', t: 'x' }],
            },
          ],
        },
      },
    ],
  }
  stripCreators(pkg)
  const row = pkg.tables[0].data.rows[0]
  assert.equal(row._originalCreator, undefined)
  assert.equal(row._originalId, 'r1')
  assert.equal(row.tarefas[0]._originalCreator, undefined)
  assert.equal(row.tarefas[0]._originalId, 's1')
  // A package without rows (exportType 'structure') must not blow up.
  stripCreators({ tables: [{ structure: {} }] })

  writeOut('autocheck: ok')
}

// ── entrada ───────────────────────────────────────────────────────────────

async function main() {
  const report = new Report()
  const files = (await readdir(DEFINITIONS_DIR))
    .filter((name) => name.endsWith('.json'))
    .sort()

  if (files.length === 0) {
    writeErr(`Nenhuma definição em ${DEFINITIONS_DIR}`)
    process.exit(1)
  }

  const ids = new Map()

  for (const file of files) {
    let app = null

    try {
      app = JSON.parse(await readFile(join(DEFINITIONS_DIR, file), 'utf8'))
    } catch (error) {
      report.add(file, `JSON inválido — ${error.message}`)
      continue
    }

    if (ids.has(app.id)) {
      report.add(file, `o id "${app.id}" já é usado por ${ids.get(app.id)}`)
    }
    ids.set(app.id, file)

    checkApp(report, file, app)
  }

  if (process.argv.includes('--self-check')) selfCheck()
  if (process.argv.includes('--check-enums')) await checkEnums(report)

  if (report.ok) {
    writeOut(`${files.length} definições conferidas, nenhum problema.`)
    return
  }

  const byWhere = new Map()
  for (const problem of report.problems) {
    if (!byWhere.has(problem.where)) byWhere.set(problem.where, [])
    byWhere.get(problem.where).push(problem.message)
  }

  for (const [where, messages] of byWhere) {
    writeErr(`\n${where}`)
    for (const message of messages) writeErr(`  - ${message}`)
  }

  writeErr(
    `\n${report.problems.length} problema(s) em ${byWhere.size} lugar(es).`,
  )
  process.exit(1)
}

try {
  await main()
} catch (error) {
  writeErr(`\nFalhou: ${error.message}`)
  process.exit(1)
}
