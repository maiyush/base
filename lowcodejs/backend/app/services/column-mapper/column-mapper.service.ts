import { FieldRules, INTEGER_REGEX } from '@lowcodejs/shared'
import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  RowPayload,
  RowPayloadValue,
  Field,
  TableImportColumnConfig,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { DateTime } from 'luxon'

import { DateFormat } from '#core/date-format'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import { DateContract } from '#services/date/date.contract'
import { Env } from '#start/env'

/**
 * A file column already tied to the created field.
 *
 * `valueToId` is what closes the circle of the three types with side effects: the
 * cell brings **text** ("fictional creature") and the row stores an **id** -- the option
 * id in DROPDOWN, the target row id in RELATIONSHIP. The map is built after
 * creation, when the ids exist, and the key is the **normalized** value by the
 * same rule that grouped the options.
 */
export type ColumnMapping = {
  readonly config: TableImportColumnConfig
  readonly field: Field
  readonly valueToId: Map<string, string>
}

/**
 * Translates the file row into the row payload.
 *
 * It is here that this pipeline diverges from the generic `csv-import`, and the reason the
 * queue is separate: that one's `FieldService.coerce` returns the **raw label**
 * in a DROPDOWN field, while the row stores the option id.
 */
@Service()
export default class ColumnMapperService {
  constructor(
    private readonly analyzer: ColumnAnalyzerService,
    private readonly date: DateContract,
  ) {}

  mapRow(row: string[], mappings: ColumnMapping[]): RowPayload {
    const payload: RowPayload = {}

    for (const mapping of mappings) {
      const cell = row[mapping.config.index] ?? ''
      const value = this.mapCell(cell, mapping)

      // `undefined` is "do not touch this field": an empty cell or a value that did not
      // resolve. Writing `null` instead would erase the field default.
      if (value === undefined) continue
      payload[mapping.field.slug] = value
    }

    return payload
  }

  /**
   * The value of a cell. `undefined` means "do not touch this field" --
   * an empty cell or a value that did not resolve -- and the caller does not include it in the
   * payload.
   */
  mapCell(cell: string, mapping: ColumnMapping): RowPayloadValue | undefined {
    const { config, field } = mapping
    const trimmed = cell.trim()

    if (!trimmed) return undefined

    if (field.type === FIELD_TYPE.DATE) {
      // By the format chosen in the mapping: `new Date("01/03/2026")` reads in the
      // American standard and stored January 3 for whoever chose
      // dd/MM/yyyy. ISO (what the spreadsheet exports as a date) comes after.
      //
      // The read is in UTC, and what is used from it are the wall-clock parts:
      // they become the day (date-only field, noon UTC) or the instant in the instance
      // time zone (field with time), as in the CSV import. Storing the instant
      // read in UTC was storing the UTC midnight: Brazil saw the previous day.
      if (field.format) {
        const formatted = DateTime.fromFormat(trimmed, field.format, {
          zone: 'utc',
        })
        if (formatted.isValid)
          return this.dateFromParts(formatted, field.format)
      }

      const loose = this.date.parse(trimmed)
      if (!loose) return undefined
      return this.dateFromParts(
        DateTime.fromJSDate(loose, { zone: 'utc' }),
        field.format,
      )
    }

    // DROPDOWN and RELATIONSHIP store an **id**, never the cell text. The map
    // resolves by the normalized value with the same rule that grouped the options.
    if (
      field.type === FIELD_TYPE.DROPDOWN ||
      field.type === FIELD_TYPE.RELATIONSHIP
    ) {
      const ids: string[] = []

      for (const token of this.analyzer.tokens(trimmed, config.delimiter)) {
        const key = this.analyzer.normalizeValue(token, config.normalizeCase)
        const id = mapping.valueToId.get(key)
        if (id && !ids.includes(id)) ids.push(id)
      }

      // No resolved id is the same as an empty cell: the record stays without an
      // option / without a link, not with an invalid value.
      if (ids.length === 0) return undefined

      // A single field takes only the first: the row stores a list in both cases, and
      // leaving two ids in a `multiple: false` field fails validation.
      if (!field.multiple) return [ids[0] ?? '']
      return ids
    }

    // Normalizes **only** when the whole cell is the number: `007` becomes `7`, which
    // is the same data written better. `parseInt` alone would accept `1.9` in an
    // INTEGER column and store `1` -- silent data loss. A value that does not
    // match stays raw and the validation refuses it, with the row going into the report.
    if (field.format === FIELD_FORMAT.INTEGER && INTEGER_REGEX.test(trimmed)) {
      return String(Number.parseInt(trimmed, 10))
    }

    // `$ 651,11` and `1.200,00` become `651.11` and `1200`: it is the only format
    // the DECIMAL validation accepts.
    if (field.format === FIELD_FORMAT.DECIMAL) {
      return FieldRules.parseLocalizedNumber(trimmed) ?? trimmed
    }

    return trimmed
  }

  /** Wall-clock parts read (in UTC) to the stored value. */
  private dateFromParts(date: DateTime, format: string | null): string {
    const parts = { year: date.year, month: date.month, day: date.day }
    if (DateFormat.isDateOnlyMask(format))
      return DateFormat.calendarDayToUtc(parts).toISOString()
    return DateFormat.zonedTimeToUtc(
      {
        ...parts,
        hour: date.hour,
        minute: date.minute,
        second: date.second,
      },
      Env.APP_TIMEZONE,
    ).toISOString()
  }
}
