import { readFieldDate } from '#/lib/date-only'
import {
  localDaysBetween,
  parseLocalISO,
  startOfLocal,
} from '#/lib/local-calendar'
import type { RowReadValue } from '#/lib/row-read'
import { readIds, readText } from '#/lib/row-read'
import type {
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { BarStyle } from './gantt-types'

/**
 * `format` is the field one: only a date-only field reads the saved day (`lib/format-date`), and the
 * bar does not move back a day in a time zone west of the one that saved it.
 */
export function parseDate(
  value: RowReadValue,
  format?: string | null,
): Date | null {
  const text = readText(value)
  if (!text) return null
  const d = parseLocalISO(text)
  if (!d) return null
  if (format === undefined) return d
  return readFieldDate(text, format)
}

export function getStatusLabel(
  row: WorkspaceRowShowResponse,
  listField?: WorkspaceFieldShowResponse,
): { id: string; label: string; color: string | null } | null {
  if (!listField) return null
  const raw = readIds(row[listField.slug])
  const optionId = raw[0]
  if (!optionId) return null
  const option = listField.dropdown?.find(
    (o: WorkspaceFieldDropdownResponse) => o.id === optionId,
  )
  if (!option) return null
  return { id: option.id, label: option.label, color: option.color }
}

export function getBarStyle(
  start: Date | null,
  end: Date | null,
  viewStart: Date,
  dayWidth: number,
  daysCount: number,
): BarStyle | null {
  if (!start) return null
  const barStart = startOfLocal(start, 'day')
  let barEnd = barStart
  if (end) barEnd = startOfLocal(end, 'day')
  const offsetDays = localDaysBetween(viewStart, barStart)
  const durationDays = Math.max(localDaysBetween(barStart, barEnd), 1)

  if (offsetDays + durationDays < 0 || offsetDays > daysCount) return null

  return {
    left: Math.max(offsetDays, 0) * dayWidth,
    width: Math.min(
      durationDays * dayWidth,
      (daysCount - Math.max(offsetDays, 0)) * dayWidth,
    ),
  }
}
