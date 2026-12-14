/**
 * What the seed and the validator of the catalog apps **both** need.
 *
 * It exists so the validator does not import the seed: `seed-repository-apps.mjs` calls
 * `main()` at the module top level, so any `import` of it would really publish
 * instead of checking.
 *
 * The tables below are copies of backend enums. They are copies because these
 * scripts are plain `.mjs` and the backend is TypeScript with path aliases — there is no
 * possible import without a build. The validator has a drift test
 * (`--check-enums`) that rereads the source and complains when the two diverge.
 */

/** `shared/src/enums/field-type.ts` → `FIELD_TYPE`, without the native ones. */
export const FIELD_TYPES = [
  'TEXT_SHORT',
  'TEXT_LONG',
  'DROPDOWN',
  'DATE',
  'RELATIONSHIP',
  'FILE',
  'FIELD_GROUP',
  'REACTION',
  'EVALUATION',
  'CATEGORY',
  'USER',
  'USER_GROUP',
  'HTML_CONTENT',
]

/** `FIELD_FORMAT`, grouped by the field type that accepts each format. */
export const FORMATS_BY_TYPE = {
  TEXT_SHORT: [
    'ALPHA_NUMERIC',
    'INTEGER',
    'DECIMAL',
    'URL',
    'EMAIL',
    'PASSWORD',
    'PHONE',
    'CNPJ',
    'CPF',
  ],
  TEXT_LONG: ['RICH_TEXT', 'PLAIN_TEXT'],
  DATE: [
    'dd/MM/yyyy',
    'MM/dd/yyyy',
    'yyyy/MM/dd',
    'dd/MM/yyyy HH:mm:ss',
    'MM/dd/yyyy HH:mm:ss',
    'yyyy/MM/dd HH:mm:ss',
    'dd-MM-yyyy',
    'MM-dd-yyyy',
    'yyyy-MM-dd',
    'dd-MM-yyyy HH:mm:ss',
    'MM-dd-yyyy HH:mm:ss',
    'yyyy-MM-dd HH:mm:ss',
    // The keys are accepted **in the definition**, not by the API: whoever translates is
    // `resolveFormat` below, when building the field body. See why
    // in the `FORMAT_KEY_TO_VALUE` comment.
    'DD_MM_YYYY',
    'MM_DD_YYYY',
    'YYYY_MM_DD',
    'DD_MM_YYYY_HH_MM_SS',
    'MM_DD_YYYY_HH_MM_SS',
    'YYYY_MM_DD_HH_MM_SS',
    'DD_MM_YYYY_DASH',
    'MM_DD_YYYY_DASH',
    'YYYY_MM_DD_DASH',
    'DD_MM_YYYY_HH_MM_SS_DASH',
    'MM_DD_YYYY_HH_MM_SS_DASH',
    'YYYY_MM_DD_HH_MM_SS_DASH',
  ],
}

/**
 * `FIELD_FORMAT` key -> the value the API accepts.
 *
 * `POST /tables/:slug/fields` validates with `z.enum(Object.values(FIELD_FORMAT))`
 * (`features/field/_shared.validator.ts`): **only the values**. Sending
 * `DD_MM_YYYY` back returns 400.
 *
 * The key->value translation exists on the server, but only in
 * `features/table/_shared.validator.ts`, which serves the **schema import** --
 * another route, which the seed does not use. Writing `dd/MM/yyyy` in the definitions
 * would work and be unreadable, so the translation happens here.
 */
export const FORMAT_KEY_TO_VALUE = {
  DD_MM_YYYY: 'dd/MM/yyyy',
  MM_DD_YYYY: 'MM/dd/yyyy',
  YYYY_MM_DD: 'yyyy/MM/dd',
  DD_MM_YYYY_HH_MM_SS: 'dd/MM/yyyy HH:mm:ss',
  MM_DD_YYYY_HH_MM_SS: 'MM/dd/yyyy HH:mm:ss',
  YYYY_MM_DD_HH_MM_SS: 'yyyy/MM/dd HH:mm:ss',
  DD_MM_YYYY_DASH: 'dd-MM-yyyy',
  MM_DD_YYYY_DASH: 'MM-dd-yyyy',
  YYYY_MM_DD_DASH: 'yyyy-MM-dd',
  DD_MM_YYYY_HH_MM_SS_DASH: 'dd-MM-yyyy HH:mm:ss',
  MM_DD_YYYY_HH_MM_SS_DASH: 'MM-dd-yyyy HH:mm:ss',
  YYYY_MM_DD_HH_MM_SS_DASH: 'yyyy-MM-dd HH:mm:ss',
}

/** What goes into the field body: the canonical value, never the key. */
export function resolveFormat(format) {
  if (!format) return null
  return FORMAT_KEY_TO_VALUE[format] ?? format
}

/** `TABLE_STYLE`. */
export const TABLE_STYLES = [
  'LIST',
  'GALLERY',
  'DOCUMENT',
  'CARD',
  'MOSAIC',
  'KANBAN',
  'FORUM',
  'CALENDAR',
  'GANTT',
  'FILES',
]

/** `BUILTIN_TABLE_TEMPLATE_IDS` — what `POST /tools/clone-table` accepts. */
export const BUILTIN_TEMPLATES = [
  'KANBAN_TEMPLATE',
  'CARDS_TEMPLATE',
  'MOSAIC_TEMPLATE',
  'DOCUMENT_TEMPLATE',
  'FORUM_TEMPLATE',
  'CALENDAR_TEMPLATE',
  'DOCUMENTS_TEMPLATE',
]

/**
 * The style each built-in template delivers.
 *
 * Declaring `template: KANBAN_TEMPLATE` with `style: CALENDAR` is a mistake of whoever
 * wrote the definition, not an exotic combination: the template defines the shape,
 * and the shape is what decides the style.
 */
export const TEMPLATE_STYLE = {
  KANBAN_TEMPLATE: ['KANBAN', 'GANTT'],
  CARDS_TEMPLATE: ['CARD'],
  MOSAIC_TEMPLATE: ['MOSAIC'],
  DOCUMENT_TEMPLATE: ['DOCUMENT'],
  FORUM_TEMPLATE: ['FORUM'],
  CALENDAR_TEMPLATE: ['CALENDAR'],
  DOCUMENTS_TEMPLATE: ['FILES'],
}

/**
 * Fields each built-in template delivers, so the validator can check
 * `rows` in a table coming from `template`.
 *
 * Only KANBAN is here because only it is used by the definitions. Adding
 * another means reading the template's `buildXFields()` in
 * `backend/app/extensions/core/tools/clone-table/templates/`.
 */
export const TEMPLATE_FIELDS = {
  KANBAN_TEMPLATE: {
    label: 'Título',
    fields: [
      'Título',
      'Descrição',
      'Membros',
      'Membros notificados',
      'Conclusão notificada',
      'Status anterior',
      'Data de vencimento',
      'Data de início',
      'Porcentagem concluída',
      'Lista',
      'Anexos',
      'Tarefas',
      'Comentários',
    ],
    // The template's `lista` is born with these three, and it is what becomes a board
    // column. An example row with "Em análise" would land on an id that does not exist.
    dropdowns: { Lista: ['A Fazer', 'Fazendo', 'Feito'] },
  },
}

/**
 * The shape the value must have, per field format.
 *
 * The `format` is not label decoration: the frontend resolves the **typing
 * mask** through it (`lib/field-masks.ts`). A CNPJ in a `CPF` field goes in
 * with the wrong mask and the user cannot fix it — and nothing on the server
 * complains, because value validation lives in `validations[]`, which the
 * definitions do not use.
 *
 * Only the formats with a checkable shape go here; `ALPHA_NUMERIC` and the
 * text ones are left out on purpose.
 */
export const FORMAT_SHAPE = {
  EMAIL: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i,
  PHONE: /^\(?\d{2}\)?[\s-]?\d{4,5}-?\d{4}$/,
  CPF: /^\d{3}\.\d{3}\.\d{3}-\d{2}$/,
  CNPJ: /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/,
  URL: /^https?:\/\/\S+$/i,
  INTEGER: /^-?\d+$/,
  DECIMAL: /^-?\d+(\.\d+)?$/,
  DD_MM_YYYY: /^\d{2}\/\d{2}\/\d{4}$/,
  DD_MM_YYYY_HH_MM_SS: /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/,
}

/** `layoutFields` roles (`table.model.ts`). */
export const LAYOUT_ROLES = [
  'title',
  'description',
  'cover',
  'category',
  'startDate',
  'endDate',
  'color',
  'participants',
  'reminder',
]

/**
 * Slugs every native field already takes (`FIELD_NATIVE_LIST`), plus the paths
 * `ModelBuilder` injects without going through a field.
 */
export const RESERVED_SLUGS = new Set([
  '_id',
  'creator',
  'createdAt',
  'updatedAt',
  'updater',
  'status',
  'trashedAt',
  'sharedRowSlug',
])

/** Espelha o `.max(40)` de `features/table/_shared.validator.ts`. */
export const TABLE_NAME_MAX = 40

/** Mirrors the schema import's per-table field ceiling. */
export const FIELDS_PER_TABLE_MAX = 100

/** The server's table name regex (`tableName()`). */
export const TABLE_NAME_PATTERN =
  /^[a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ0-9\s\-_]+$/

/** The same normalization the server's `SlugService` applies to a label. */
export function slugify(label) {
  return String(label)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * The table name **prefixed by the app**.
 *
 * The draft was born with the definition's raw name (`Produtos`), and any table
 * with the same name in the workspace brought the publication down with
 * `409 TABLE_ALREADY_EXISTS` — generic names like Produtos, Contatos and
 * Documentos collide easily in a real workspace.
 *
 * The prefix solves it on both sides: here, at publication time, and in the
 * consumer's installation, which now gets the app's tables grouped by name instead
 * of fighting over `Produtos` with what it already has.
 *
 * The prefix comes from `prefix` in the definition, and not from `name`, because of the
 * 40-character ceiling: "Controle de Estoque - Categorias de Produto" has 43 and the
 * server refuses with 400. With `prefix: "Estoque"` the same name drops to 31.
 */
export function draftTableName(app, table) {
  return `${app.prefix ?? app.name} - ${table.name}`
}

/**
 * A DROPDOWN option from a string **or** from `{ label, color }`.
 *
 * The color is not decoration: the CALENDAR's `layoutFields.color` points to a DROPDOWN,
 * and without `color` on the option the event comes out with no color at all on the calendar.
 */
export function dropdownOptions(entries) {
  return entries.map((entry) => {
    let label = entry
    let color = null

    if (entry && typeof entry === 'object') {
      label = entry.label
      color = entry.color ?? null
    }

    const option = { id: slugify(label), label }
    if (color) option.color = color
    return option
  })
}

/**
 * The CATEGORY tree. Accepts a string (leaf) or `{ label, children: [...] }`.
 *
 * DOCUMENT requires a CATEGORY field to show up in the view selector
 * (`getAllowedTableStyles`), and it is by this tree that it groups the blocks.
 */
export function categoryTree(entries) {
  return entries.map((entry) => {
    let label = entry
    let children = []

    if (entry && typeof entry === 'object') {
      label = entry.label
      children = categoryTree(entry.children ?? [])
    }

    return { id: slugify(label), label, children }
  })
}

/**
 * Flattens the CATEGORY tree into `label -> id` pairs.
 */
function flattenCategory(nodes, into) {
  for (const node of nodes ?? []) {
    if (node?.label) into.set(String(node.label), String(node.id))
    flattenCategory(node?.children, into)
  }
  return into
}

/**
 * Resolves an option's id by its **label**, reading the field's real options.
 *
 * Slugifying the label gets the common case right and fails exactly where it hurts: the
 * KANBAN_TEMPLATE is born with `lista` ids `todo`/`doing`/`done` and labels
 * "A Fazer"/"Fazendo"/"Feito" -- `slugify('A Fazer')` would give `a-fazer`, an id that
 * does not exist, and the row would enter the board without a column. The slug is only left as
 * the last resort, for when the definition already wrote the id.
 */
function optionId(field, label) {
  const wanted = String(label)
  const byLabel = new Map()

  for (const option of field.dropdown ?? []) {
    if (option?.label) byLabel.set(String(option.label), String(option.id))
  }
  flattenCategory(field.category, byLabel)

  const found = byLabel.get(wanted)
  if (found) return found

  // Did it already come as an id? Then return it as is.
  for (const id of byLabel.values()) {
    if (id === wanted) return wanted
  }

  return slugify(wanted)
}

/**
 * Converts a definition value into what `POST /rows` expects.
 *
 * The row body is keyed by **field slug**, and the value format changes
 * with the type: text and date go raw, and DROPDOWN/CATEGORY/USER/RELATIONSHIP go
 * as an **array of ids**.
 */
/**
 * `dd/MM/yyyy [HH:mm:ss]` -> ISO 8601, which is what `POST /rows` accepts.
 *
 * The field `format` is **display**; the written value is a date. The payload
 * validator (`payload-validator.service.ts`) only does `new Date(value)` and checks
 * that it is not `Invalid Date` -- and there lies the trap: `14/03/1992` blows up with
 * "formato ISO 8601", but `07/07/2026` **passes**, read as July 7 in the
 * American format. Day and month swapped, with no error at all, on every date whose day
 * is 12 or less.
 *
 * That is why the conversion is explicit, and not a `new Date()` over the text.
 */
function toISO(value) {
  const text = String(value).trim()
  const match = text.match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}:\d{2}))?$/,
  )
  if (!match) return text

  const [, day, month, year, time] = match
  if (time) return `${year}-${month}-${day}T${time}`
  return `${year}-${month}-${day}`
}

export function rowValue(field, value, rowIdsByTable) {
  if (value === null || value === undefined) return null

  if (field.type === 'DATE') return toISO(value)

  if (field.type === 'DROPDOWN' || field.type === 'CATEGORY') {
    const labels = [].concat(value)
    return labels.map((label) => optionId(field, label))
  }

  if (field.type === 'RELATIONSHIP') {
    const targetSlug = field.relationship?.table?.slug
    const labels = [].concat(value)
    const ids = []

    for (const label of labels) {
      const id = rowIdsByTable.get(targetSlug)?.get(String(label))
      if (!id) {
        throw new Error(
          `linha referencia "${label}", que nenhuma linha anterior criou`,
        )
      }
      ids.push(id)
    }

    return ids
  }

  return String(value)
}

/**
 * Strips `_originalCreator` from the package rows.
 *
 * The exporter writes, on each row, the `_id` of whoever created it -- and whoever creates the
 * example rows is the MASTER user who published. The importer trusts that
 * field (`import-table.use-case.ts`) and writes it as `creator` in the destination
 * installation, where that `_id` does not exist: the `ref: 'User'` does not populate, the
 * "Criador" column stays empty, and the ObjectId of a central account travels inside
 * every published package.
 *
 * Without the field, the importer falls back to `payload.ownerId` -- whoever installed, which is
 * the right authorship for a template's demonstration data.
 *
 * This only came to exist with `exportType: 'full'`. While the package was only
 * `structure`, there were no rows, and there was no creator to leak.
 *
 * **`_originalId` must survive.** It is by it that the importer's Phase D
 * (`backfillRelationships`) finds the row again and remaps the relationships:
 * deleting it along with the rest would silently break every link between example rows. The
 * validator's self-check enforces that.
 */
export function stripCreators(pkg) {
  for (const table of pkg?.tables ?? []) {
    for (const row of table?.data?.rows ?? []) {
      delete row._originalCreator

      // A FIELD_GROUP subdocument carries its own creator.
      for (const value of Object.values(row)) {
        if (!Array.isArray(value)) continue
        for (const sub of value) {
          if (sub && typeof sub === 'object') delete sub._originalCreator
        }
      }
    }
  }
}
