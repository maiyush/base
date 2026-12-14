import { CategoryTree, RichText } from '@lowcodejs/shared'
import {
  MaskedText,
  FIELD_FORMAT,
  FIELD_TYPE,
  REACTION_TYPE,
  type Role,
  RowValues,
  ROLE_LABEL,
  UserRoles,
} from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  Row,
  RowFormattableValue,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DateFormat } from '#core/date-format'
import { ObjectIds } from '#repositories/shared/object-id'
import { DateContract } from '#services/date/date.contract'
import type { FieldType } from '#services/field/internal/field-value-reader/field-value-reader.service'
import { Env } from '#start/env'

export type FieldValueFormatContext = {
  /** Field type (dynamic tables). */
  readonly fieldType?: FieldType
  /** When the field is FILE, decide between filename and URL. */
  readonly preferUrlForFiles?: boolean
  /**
   * The whole field. With it the text comes out as the screen shows: the option label
   * (not the id), the category path, the date in the field mask, the rating/reaction
   * summary. Without it, only `fieldType` decides.
   */
  readonly field?: Field
  /** IANA time zone of the requester; the date comes out on their clock. Without it, the process one. */
  readonly timeZone?: string
  /** Table groups: the subfields of a FIELD_GROUP come out by name. */
  readonly groups?: GroupConfiguration[]
}

export type FieldExportContext = {
  /** Table groups: the subfields of a FIELD_GROUP. */
  readonly groups?: GroupConfiguration[]
  /**
   * Time zone in which a date with time is written (that of the exporter browser).
   * Default: `APP_TIMEZONE`. A date-only field ignores it: it comes out by the UTC day.
   */
  readonly timeZone?: string
}

// Keys tried, in order, to label a populated relationship. Reads an
// already loaded object key, including system ones (`email` of a user);
// the import lists match a spreadsheet value with a field slug, and that is why
// they differ (see `DISPLAY_CANDIDATE_FIELDS` and `DISPLAY_CANDIDATE_SLUGS`).
const RELATION_DISPLAY_KEYS = [
  'name',
  'title',
  'label',
  'email',
  'slug',
] as const

// The stored type arrives from the database as text: the map indexes by `string`, and
// `satisfies` demands a label for each reaction type.
const REACTION_LABEL: ReadonlyMap<string, string> = new Map(
  Object.entries({
    [REACTION_TYPE.LIKE]: 'Curtir',
    [REACTION_TYPE.UNLIKE]: 'Não curtir',
  } satisfies Record<ValueOf<typeof REACTION_TYPE>, string>),
)

const DEFAULT_EXPORT_DATE_MASK = 'dd/MM/yyyy'

type FieldExporter = (
  value: RowFormattableValue,
  field: Field,
  context: FieldExportContext,
) => string

/**
 * The value of a field as CSV text, as the screen shows it. The shape of the
 * read value comes from `RowValues.shapeOf` (the database document boundary);
 * here only the `switch` over it. `internal/` of the `FieldService` facade.
 */
@Service()
export default class FieldValueExportService {
  constructor(private readonly date: DateContract) {}

  /** Safe textual representation for CSV. */
  format(
    value: RowFormattableValue,
    context: FieldValueFormatContext = {},
  ): string {
    if (value === null || value === undefined) return ''

    // With the field, out comes what the screen shows (label, date in the mask and time zone).
    if (context.field) {
      return this.formatForExport(value, context.field, {
        timeZone: context.timeZone,
        groups: context.groups,
      })
    }

    const shape = RowValues.shapeOf(value)
    switch (shape.kind) {
      case 'empty':
        return ''
      case 'date':
        return shape.value.toISOString()
      case 'text':
        // Rich TEXT_LONG stores the Tiptap JSON document, and legacy rows
        // still hold Markdown or HTML: `RichText.toPlainText` reads all three,
        // so the CSV cell never shows JSON, `**`, `##` or `[x](y)`.
        if (context.fieldType === FIELD_TYPE.TEXT_LONG)
          return RichText.toPlainText(shape.value)
        return shape.value
      case 'scalar':
        return String(shape.value)
      case 'list':
        return shape.items
          .map((item) => this.format(item, context))
          .filter((text) => text.length > 0)
          .join('; ')
      case 'document':
        return this.formatDocument(shape.value, context)
      case 'other':
        // ObjectId becomes the hex; an object that is neither a row document nor an id stays
        // without text, instead of `[object Object]`.
        return ObjectIds.idOfOrNull(shape.value) ?? ''
      default: {
        const unreachable: never = shape
        return unreachable
      }
    }
  }

  /**
   * Readable text of a value for the export: option label (DROPDOWN), category
   * path, date in the field format and the instance time zone, reaction
   * count, rating average, group subfields.
   */
  formatForExport(
    value: RowFormattableValue,
    field: Field,
    context: FieldExportContext = {},
  ): string {
    if (value === null || value === undefined) return ''

    const exporter = this.exporters[field.type]
    if (exporter) return exporter(value, field, context)

    const text = RowValues.textOrNull(value)

    // Decimal comes out with a comma, as the screen shows and the import reads ("1234,5"):
    // the dot of the stored value became "1234.5" in the Brazilian spreadsheet.
    if (
      field.type === FIELD_TYPE.TEXT_SHORT &&
      field.format === FIELD_FORMAT.DECIMAL &&
      text !== null &&
      /^-?\d+(\.\d+)?$/.test(text.trim())
    ) {
      return text.trim().replace('.', ',')
    }

    // CPF, CNPJ and phone store only the digits; the spreadsheet comes out masked,
    // as the screen shows (and as the import reads back).
    if (
      field.type === FIELD_TYPE.TEXT_SHORT &&
      MaskedText.has(field.format) &&
      text !== null
    ) {
      return MaskedText.display(field.format, text)
    }

    if (field.type === FIELD_TYPE.TEXT_LONG && text !== null) {
      // The line break stays: the CSV quotes the cell and the spreadsheet respects it.
      return RichText.toPlainText(text, { keepLines: true })
    }

    return this.format(value, { fieldType: field.type })
  }

  /** A type with its own text in the spreadsheet; what is not here comes out through `format`. */
  private readonly exporters: Partial<Record<FieldType, FieldExporter>> = {
    [FIELD_TYPE.DROPDOWN]: (value, field) =>
      this.joinList(value, (item) => this.dropdownLabel(item, field)),
    [FIELD_TYPE.CATEGORY]: (value, field) =>
      this.joinList(value, (item) => this.categoryLabel(item, field)),
    [FIELD_TYPE.DATE]: (value, field, context) =>
      this.formatDateField(value, field, context),
    [FIELD_TYPE.CREATED_AT]: (value, field, context) =>
      this.formatDateField(value, field, context),
    [FIELD_TYPE.UPDATED_AT]: (value, field, context) =>
      this.formatDateField(value, field, context),
    [FIELD_TYPE.TRASHED_AT]: (value, field, context) =>
      this.formatDateField(value, field, context),
    [FIELD_TYPE.REACTION]: (value) => this.formatReactions(value),
    [FIELD_TYPE.EVALUATION]: (value) => this.formatEvaluations(value),
    [FIELD_TYPE.FIELD_GROUP]: (value, field, context) =>
      this.formatGroupItems(value, field, context),
    [FIELD_TYPE.USER_GROUP]: (value, field) =>
      this.formatUserGroups(value, field),
    [FIELD_TYPE.RELATIONSHIP]: (value, field) =>
      this.formatRelationships(value, field),
  }

  private formatDocument(value: Row, context: FieldValueFormatContext): string {
    if (context.fieldType === FIELD_TYPE.FILE) {
      return this.formatFile(value, context)
    }

    const label = RowValues.textOrNull(value.label ?? null)
    if (label !== null) return label

    const display = this.pickRelationDisplay(value)
    if (display) return display

    try {
      return JSON.stringify(value)
    } catch {
      // Legitimate: a circular value has no text form to show.
      return ''
    }
  }

  private formatDateField(
    value: RowFormattableValue,
    field: Field,
    context: FieldExportContext,
  ): string {
    let mask = DEFAULT_EXPORT_DATE_MASK
    if (field.type !== FIELD_TYPE.DATE) mask = 'dd/MM/yyyy HH:mm:ss'
    if (field.type === FIELD_TYPE.DATE && field.format) mask = field.format
    // A calendar day comes out by the UTC day, as the screen shows it; an instant comes out
    // in the exporter time zone (the browser one, when it sends it).
    let timeZone = context.timeZone ?? Env.APP_TIMEZONE
    if (DateFormat.isDateOnlyMask(mask)) timeZone = 'UTC'
    return this.joinList(value, (item) => {
      // A value that is not a date (legacy text, import junk) comes out as it came:
      // `formatLocal` would throw `RangeError` on the invalid date.
      const date = this.dateOf(item)
      if (!date || Number.isNaN(date.getTime())) return this.format(item)
      return this.date.formatLocal(date, mask, timeZone)
    })
  }

  /** The date of a read item: its own, or the text that `date` reads. */
  private dateOf(item: RowFormattableValue): Date | null {
    const shape = RowValues.shapeOf(item)
    if (shape.kind === 'date') return shape.value
    if (shape.kind === 'text' && shape.value.trim())
      return this.date.parse(shape.value)
    return null
  }

  // A system group is stored with an English name ("Manager"); the spreadsheet
  // shows the pt-BR label the screen uses, read by slug.
  private formatUserGroups(value: RowFormattableValue, field: Field): string {
    return this.joinList(value, (item) => {
      const slug = RowValues.textOrNull(
        RowValues.documentOrNull(item)?.slug ?? null,
      )
      let role: Role | null = null
      if (slug !== null) role = UserRoles.ofSlug(slug)
      if (role) return ROLE_LABEL[role]
      return this.format(item, { fieldType: field.type })
    })
  }

  private formatRelationships(
    value: RowFormattableValue,
    field: Field,
  ): string {
    const displaySlug = field.relationship?.field?.slug
    return this.joinList(value, (item) => {
      const doc = RowValues.documentOrNull(item)
      if (displaySlug && doc) {
        const display = this.format(doc[displaySlug])
        if (display) return display
      }
      return this.format(item, { fieldType: field.type })
    })
  }

  /** Each item of the value (list or single) as text, without the empty ones, in "a; b". */
  private joinList(
    value: RowFormattableValue,
    toText: (item: RowFormattableValue) => string,
  ): string {
    return RowValues.listOf(value)
      .map(toText)
      .filter((text) => text.length > 0)
      .join('; ')
  }

  private dropdownLabel(item: RowFormattableValue, field: Field): string {
    const text = RowValues.textOrNull(item)
    if (text === null) return this.format(item)
    const option = (field.dropdown ?? []).find(
      (entry) => entry.id === text || entry.label === text,
    )
    return option?.label ?? text
  }

  private categoryLabel(item: RowFormattableValue, field: Field): string {
    const text = RowValues.textOrNull(item)
    if (text === null) return this.format(item)
    // Label path from the root to the `item` node (by id or exact label).
    const path = CategoryTree.path(
      field.category ?? [],
      (node) => node.id === text || node.label === text,
    )
    if (path) return path.join(' > ')
    return text
  }

  private formatReactions(value: RowFormattableValue): string {
    const counts = new Map<string, number>()
    for (const item of RowValues.listOf(value)) {
      const type = RowValues.textAt(item, 'type')
      if (type === null) continue
      counts.set(type, (counts.get(type) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([type, total]) => `${REACTION_LABEL.get(type) ?? type}: ${total}`)
      .join('; ')
  }

  private formatEvaluations(value: RowFormattableValue): string {
    const scores: number[] = []
    for (const item of RowValues.listOf(value)) {
      const score = RowValues.numberAt(item, 'value')
      if (Number.isFinite(score)) scores.push(score)
    }
    if (scores.length === 0) return ''
    const average =
      scores.reduce((sum, score) => sum + score, 0) / scores.length
    let label = 'avaliações'
    if (scores.length === 1) label = 'avaliação'
    return `${average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} (${scores.length} ${label})`
  }

  private formatGroupItems(
    value: RowFormattableValue,
    field: Field,
    context: FieldExportContext,
  ): string {
    const group = (context.groups ?? []).find(
      (entry) => entry.slug === field.group?.slug,
    )
    const subFields = (group?.fields ?? []).filter(
      (sub) => !sub.native && !sub.trashed,
    )

    return RowValues.listOf(value)
      .map((item) => {
        const doc = RowValues.documentOrNull(item)
        if (!doc) return this.format(item)
        return subFields
          .map((sub) => {
            const text = this.formatForExport(doc[sub.slug], sub, context)
            if (!text) return ''
            return `${sub.name}: ${text}`
          })
          .filter((text) => text.length > 0)
          .join(', ')
      })
      .filter((text) => text.length > 0)
      .join(' | ')
  }

  private formatFile(value: Row, context: FieldValueFormatContext): string {
    const filename = RowValues.textOrNull(value.originalName ?? null)
    const url = RowValues.textOrNull(value.url ?? null)

    if (context.preferUrlForFiles && url) return url
    return filename ?? url ?? ''
  }

  private pickRelationDisplay(value: Row): string {
    for (const key of RELATION_DISPLAY_KEYS) {
      const candidate = RowValues.textOrNull(value[key] ?? null)
      if (candidate !== null && candidate.trim().length > 0) return candidate
    }

    return RowValues.textOrNull(value._id) ?? ''
  }
}
