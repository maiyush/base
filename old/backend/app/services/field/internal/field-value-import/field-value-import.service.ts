import { CategoryTree, FieldRules } from '@lowcodejs/shared'
import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { DateTime } from 'luxon'

import { DateFormat } from '#core/date-format'
import { DateContract } from '#services/date/date.contract'
import type { FieldType } from '#services/field/internal/field-value-reader/field-value-reader.service'
import { Env } from '#start/env'

/**
 * Resolves RELATIONSHIP display values into the corresponding ids.
 * `missing` are the labels that matched no record.
 */
export type RelationshipValueResolver = (raw: string) => {
  ids: string[]
  missing: string[]
}

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/

/** `dd/MM/yyyy`, with optional time (`HH:mm` or `HH:mm:ss`): the spreadsheet date. */
const BR_DATE_REGEX =
  /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/

// Exported as display name / filename; there is no way to rebuild the ids on
// import, so the cell is discarded.
const UNSUPPORTED_IMPORT_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.FILE,
  FIELD_TYPE.FIELD_GROUP,
])

// Exported as "valor1; valor2"; the import rebuilds the array.
const MULTI_VALUE_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
])

/**
 * The spreadsheet cell to the field value: date in the importer time zone,
 * label to the option id, localized number. `internal/` of the
 * `FieldService` facade.
 */
@Service()
export default class FieldValueImportService {
  constructor(private readonly date: DateContract) {}

  /**
   * Coercion driven by the field `type`/`format`. `undefined` means
   * "not importable" (USER, USER_GROUP, FILE, FIELD_GROUP) or an empty cell.
   * `timeZone`: time zone of a date with time (that of the importer browser).
   */
  coerce(
    raw: string,
    field: Field,
    resolveRelationship?: RelationshipValueResolver,
    timeZone: string = Env.APP_TIMEZONE,
  ): RowPayloadValue | undefined {
    if (field.type === FIELD_TYPE.RELATIONSHIP) {
      if (raw === '') return undefined
      if (!resolveRelationship) return undefined

      const { ids } = resolveRelationship(raw)
      if (ids.length === 0) return undefined
      return ids
    }

    if (UNSUPPORTED_IMPORT_TYPES.has(field.type)) return undefined
    if (raw === '') return undefined

    if (field.type === FIELD_TYPE.DATE) {
      // `dd/MM/yyyy` first: the JavaScript `Date` reads `01/02/2026` as
      // **January 2** (American MM/dd), and the Brazilian spreadsheet means
      // February 1 -- the import stored the wrong date without any error, and
      // `24/09/2026` was not even read.
      // A date-only field keeps the day (noon UTC), not the midnight of
      // a time zone: it is what the form writes, and what the screen reads without conversion.
      const dateOnly = DateFormat.isDateOnlyMask(field.format)
      // A date with time is read in the importer time zone: the export writes in the
      // browser time zone, and reading it back in the instance one shifted the hour.
      const brazilian = this.parseBrazilianDate(raw.trim(), dateOnly, timeZone)
      if (brazilian) return brazilian.toISOString()
      const isoDay = this.parseIsoDateOnly(raw.trim(), dateOnly, timeZone)
      if (isoDay) return isoDay.toISOString()
      const parsed = this.date.parse(raw)
      if (!parsed) return raw
      if (!dateOnly) return parsed.toISOString()
      const utcDay = DateTime.fromJSDate(parsed, { zone: 'utc' })
      return DateFormat.calendarDayToUtc({
        year: utcDay.year,
        month: utcDay.month,
        day: utcDay.day,
      }).toISOString()
    }

    if (MULTI_VALUE_TYPES.has(field.type)) {
      return raw
        .split(';')
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .map((part) => this.optionIdFor(part, field))
    }

    if (field.format === FIELD_FORMAT.INTEGER) {
      const parsed = parseInt(raw, 10)
      if (!Number.isNaN(parsed)) return String(parsed)
      return raw
    }

    // `parseFloat("1,5")` returned `1` and the CSV imported wrong data without
    // error. A value that is not a number stays raw and the validation refuses it.
    if (field.format === FIELD_FORMAT.DECIMAL) {
      return FieldRules.parseLocalizedNumber(raw) ?? raw
    }

    return raw
  }

  /**
   * `dd/MM/yyyy[ HH:mm[:ss]]`. Field with time: the instant in the instance
   * time zone (`APP_TIMEZONE`). Date-only field: the day, at noon UTC. A day
   * or month outside the calendar (31/02) is not a date: returns `null` and the value
   * stays raw for the validation to refuse.
   */
  private parseBrazilianDate(
    value: string,
    dateOnly: boolean,
    timeZone: string,
  ): Date | null {
    const match = BR_DATE_REGEX.exec(value)
    if (!match) return null

    const [, day, month, year, hour, minute, second] = match
    // Luxon refuses a day outside the calendar instead of rolling to the next month.
    const calendar = DateTime.utc(Number(year), Number(month), Number(day))
    if (!calendar.isValid) return null

    return this.toDay(
      {
        year: Number(year),
        month: Number(month),
        day: Number(day),
        hour: Number(hour ?? 0),
        minute: Number(minute ?? 0),
        second: Number(second ?? 0),
      },
      dateOnly,
      timeZone,
    )
  }

  /**
   * Date-only field: the day, at noon UTC (the time is ignored). Field with
   * time: the instant on the `timeZone` clock.
   */
  private toDay(
    parts: Parameters<typeof DateFormat.zonedTimeToUtc>[0],
    dateOnly: boolean,
    timeZone: string,
  ): Date {
    if (dateOnly) {
      return DateFormat.calendarDayToUtc({
        year: parts.year,
        month: parts.month,
        day: parts.day,
      })
    }
    return DateFormat.zonedTimeToUtc(parts, timeZone)
  }

  /** `yyyy-MM-dd` without time: the day, or the time zone midnight in a field with time. */
  private parseIsoDateOnly(
    value: string,
    dateOnly: boolean,
    timeZone: string,
  ): Date | null {
    const match = ISO_DATE_ONLY_REGEX.exec(value)
    if (!match) return null
    const [, year, month, day] = match
    return this.toDay(
      { year: Number(year), month: Number(month), day: Number(day) },
      dateOnly,
      timeZone,
    )
  }

  /**
   * Spreadsheet label to the option id, which is what the form writes: the
   * raw label got stored, the list showed the cell empty and the filter did not
   * match. Without a match, the text stays, and the validation refuses it.
   */
  private optionIdFor(part: string, field: Field): string {
    const wanted = part.trim().toLowerCase()

    if (field.type === FIELD_TYPE.DROPDOWN) {
      const option = (field.dropdown ?? []).find(
        (entry) =>
          entry.id === part || entry.label.trim().toLowerCase() === wanted,
      )
      return option?.id ?? part
    }

    // The export writes the path ("Hardware > Mouse"): the import reads the same,
    // descending level by level. Without it the exported file did not come back.
    if (part.includes('>')) {
      const byPath = this.categoryByPath(field.category ?? [], part)
      if (byPath) return byPath.id
    }

    const node = CategoryTree.find(field.category ?? [], (entry) => {
      if (entry.id === part) return true
      return entry.label.trim().toLowerCase() === wanted
    })
    return node?.id ?? part
  }

  /** The node at the end of `Pai > Filho`, by label, case-insensitive. */
  private categoryByPath(
    nodes: Field['category'],
    path: string,
  ): Field['category'][number] | null {
    const steps = path
      .split('>')
      .map((step) => step.trim().toLowerCase())
      .filter((step) => step.length > 0)
    let level = nodes
    let found: Field['category'][number] | null = null
    for (const step of steps) {
      found =
        level.find((entry) => entry.label.trim().toLowerCase() === step) ?? null
      if (!found) return null
      level = found.children ?? []
    }
    return found
  }
}
