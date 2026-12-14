import { RichTextContent } from '#/components/common/rich-text'
import { isValidDate, readFieldDate } from '#/lib/date-only'
import { FIELD_TYPE } from '#/lib/entity'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { getFieldBySlug, getFirstFieldByType } from '#/lib/kanban-helpers'
import { isSameLocal, shiftLocalDate, startOfLocal } from '#/lib/local-calendar'
import type { RowLooseValue } from '#/lib/row-read'
import {
  isUserDocument,
  looseFirst,
  looseList,
  looseRecord,
  looseScalar,
  readList,
} from '#/lib/row-read'
import { resolveLayoutField } from '#/lib/table'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type {
  LayoutFields,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

const DEFAULT_EVENT_COLOR = '#2563eb'

export type CalendarResolvedFields = {
  titleField?: WorkspaceFieldShowResponse
  descriptionField?: WorkspaceFieldShowResponse
  startField?: WorkspaceFieldShowResponse
  endField?: WorkspaceFieldShowResponse
  colorField?: WorkspaceFieldShowResponse
  participantsField?: WorkspaceFieldShowResponse
  reminderField?: WorkspaceFieldShowResponse
}

export type CalendarEventItem = {
  row: WorkspaceRowShowResponse
  rowId: string
  title: string
  description: string
  start: Date
  end: Date
  color: string
  colorLabel: string | null
  participants: Array<{ _id: string; name: string }>
}

function toText(value: RowLooseValue): string {
  const list = looseList(value)
  if (list) return textOf(list[0] ?? '')
  const record = looseRecord(value)
  if (record) return textOf(record.label ?? record.name ?? record.value ?? '')
  const scalar = looseScalar(value)
  if (scalar === null) return ''
  return String(scalar)
}

export function resolveCalendarFields(
  fields: Array<WorkspaceFieldShowResponse>,
  layoutFields?: LayoutFields | null,
): CalendarResolvedFields {
  const startField =
    resolveLayoutField(fields, layoutFields, 'startDate') ??
    getFieldBySlug(fields, 'data-inicio', FIELD_TYPE.DATE) ??
    getFirstFieldByType(fields, FIELD_TYPE.DATE)

  const resolvedEnd =
    resolveLayoutField(fields, layoutFields, 'endDate') ??
    getFieldBySlug(fields, 'data-termino', FIELD_TYPE.DATE) ??
    fields.find(
      (f) =>
        !f.trashed && f.type === FIELD_TYPE.DATE && f._id !== startField?._id,
    )
  let endField: WorkspaceFieldShowResponse | undefined
  if (resolvedEnd && resolvedEnd._id !== startField?._id) {
    endField = resolvedEnd
  }

  return {
    titleField:
      resolveLayoutField(
        fields,
        layoutFields,
        'title',
        FIELD_TYPE.TEXT_SHORT,
      ) ??
      getFieldBySlug(fields, 'titulo', FIELD_TYPE.TEXT_SHORT) ??
      getFirstFieldByType(fields, FIELD_TYPE.TEXT_SHORT),
    descriptionField:
      resolveLayoutField(
        fields,
        layoutFields,
        'description',
        FIELD_TYPE.TEXT_LONG,
      ) ??
      getFieldBySlug(fields, 'descricao', FIELD_TYPE.TEXT_LONG) ??
      getFirstFieldByType(fields, FIELD_TYPE.TEXT_LONG),
    startField,
    endField,
    colorField:
      resolveLayoutField(fields, layoutFields, 'color', FIELD_TYPE.DROPDOWN) ??
      getFieldBySlug(fields, 'cor', FIELD_TYPE.DROPDOWN) ??
      getFirstFieldByType(fields, FIELD_TYPE.DROPDOWN),
    participantsField:
      resolveLayoutField(fields, layoutFields, 'participants') ??
      getFieldBySlug(fields, 'participantes', FIELD_TYPE.USER),
    reminderField:
      resolveLayoutField(fields, layoutFields, 'reminder') ??
      getFieldBySlug(fields, 'lembrete', FIELD_TYPE.FIELD_GROUP),
  }
}

/** `fieldFormat` is the field's: only date-only reads the stored day (`lib/format-date`). */
export function parseRowDateValue(
  value: RowLooseValue,
  fieldFormat?: string | null,
): Date | null {
  const raw = looseFirst(value)

  if (!raw) return null

  const record = looseRecord(raw)
  if (record) {
    const nested = record.date ?? record.value ?? record.start ?? record.end
    if (!nested) return null
    const parsedNested = new Date(textOf(nested))
    if (isValidDate(parsedNested)) return parsedNested
    return null
  }

  const parsed = new Date(textOf(raw))
  if (!isValidDate(parsed)) return null
  if (fieldFormat === undefined) return parsed
  return readFieldDate(textOf(raw), fieldFormat)
}

function resolveEventColor(
  row: WorkspaceRowShowResponse,
  colorField?: WorkspaceFieldShowResponse,
): { color: string; colorLabel: string | null } {
  if (!colorField) {
    return { color: DEFAULT_EVENT_COLOR, colorLabel: null }
  }

  const raw = looseFirst(row[colorField.slug])
  if (!raw) return { color: DEFAULT_EVENT_COLOR, colorLabel: null }

  const record = looseRecord(raw)
  if (record) {
    const color = textOf(record.color ?? '').trim()
    const label = textOf(record.label ?? '').trim() || null
    if (color) return { color, colorLabel: label }
  }

  const selectedId = textOf(raw).trim()
  const option = colorField.dropdown.find((item) => item.id === selectedId)
  if (option?.color) {
    return { color: option.color, colorLabel: option.label ?? null }
  }

  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(selectedId)) {
    return { color: selectedId, colorLabel: null }
  }

  return { color: DEFAULT_EVENT_COLOR, colorLabel: option?.label ?? null }
}

export function normalizeCalendarEvents(
  rows: Array<WorkspaceRowShowResponse>,
  fields: Array<WorkspaceFieldShowResponse>,
  layoutFields?: LayoutFields | null,
): Array<CalendarEventItem> {
  const resolved = resolveCalendarFields(fields, layoutFields)
  // Narrowed into constants: the `map` callback does not inherit the narrowing.
  const { titleField, startField } = resolved
  if (!titleField || !startField) return []

  return rows
    .map((row) => {
      const start = parseRowDateValue(row[startField.slug], startField.format)
      if (!start) return null

      let rawEnd: Date | null = null
      if (resolved.endField) {
        rawEnd = parseRowDateValue(
          row[resolved.endField.slug],
          resolved.endField.format,
        )
      }
      let end = shiftLocalDate(start, { minutes: 30 })
      if (rawEnd && rawEnd.getTime() > start.getTime()) end = rawEnd

      const title = toText(row[titleField.slug]).trim() || m.common_untitled()
      let description = ''
      if (resolved.descriptionField) {
        description = RichTextContent.toPlainText(
          toText(row[resolved.descriptionField.slug]),
        )
          .replace(/\s+/g, ' ')
          .trim()
      }
      const { color, colorLabel } = resolveEventColor(row, resolved.colorField)

      let participants: Array<{ _id: string; name: string }> = []
      if (resolved.participantsField) {
        participants = readList(row[resolved.participantsField.slug])
          .filter(isUserDocument)
          .map((p) => ({ _id: String(p._id), name: String(p.name) }))
      }

      return {
        row,
        rowId: row._id,
        title,
        description,
        start,
        end,
        color,
        colorLabel,
        participants,
      } satisfies CalendarEventItem
    })
    .filter((event): event is CalendarEventItem => Boolean(event))
    .sort((a, b) => {
      const byStart = a.start.getTime() - b.start.getTime()
      if (byStart !== 0) return byStart
      const byEnd = a.end.getTime() - b.end.getTime()
      if (byEnd !== 0) return byEnd
      return a.title.localeCompare(b.title, getLocale())
    })
}

export function isMultiDayCalendarEvent(event: CalendarEventItem): boolean {
  return (
    !isSameLocal(event.start, event.end, 'day') ||
    event.end.getTime() - event.start.getTime() >= 24 * 60 * 60 * 1000
  )
}

export function eventOccursOnDay(event: CalendarEventItem, day: Date): boolean {
  const dayStart = startOfLocal(day, 'day').getTime()
  const dayEnd = startOfLocal(shiftLocalDate(day, { days: 1 }), 'day').getTime()
  return event.start.getTime() < dayEnd && event.end.getTime() > dayStart
}

/** The event range in the browser time zone, the grid's (`lib/local-calendar.ts`). */
export function formatEventTimeRange(event: CalendarEventItem): string {
  let pattern = 'dd/MM HH:mm'
  if (isSameLocal(event.start, event.end, 'day')) pattern = 'HH:mm'
  const start = formatInstantIn(event.start, pattern, BROWSER_TIME_ZONE)
  const end = formatInstantIn(event.end, pattern, BROWSER_TIME_ZONE)
  return `${start} - ${end}`
}

export function toDateTimeLocalInputValue(
  value: Date | null | undefined,
): string {
  if (!value || !isValidDate(value)) return ''
  return formatInstantIn(value, "yyyy-MM-dd'T'HH:mm", BROWSER_TIME_ZONE)
}

const HALF_HOUR_MS = 30 * 60 * 1000

/**
 * The next "round" time (multiple of 30 min) from `value`. A new
 * schedule was born with the clock minute (14:37); a time that is already
 * round stays as is.
 */
export function roundUpToHalfHour(value: Date): Date {
  const time = value.getTime()
  const rounded = Math.ceil(time / HALF_HOUR_MS) * HALF_HOUR_MS
  return new Date(rounded)
}
