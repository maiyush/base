// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { parseDate } from '#/components/common/datepicker/datepicker-utils'
import { normalizeCalendarEvents } from '#/lib/calendar-helpers'
import { FIELD_TYPE } from '#/lib/entity'
import { formatRating } from '#/lib/i18n'
import { compareRowsByField } from '#/lib/kanban-helpers'
import {
  makeField,
  makeRow,
  makeUser,
  makeWorkspaceMember,
} from '#/lib/test-factories'
import { baseLocale, overwriteGetLocale } from '#/paraglide/runtime.js'
import { filterMembers } from '#/routes/_private/workspaces/-components/members-sheet'

/**
 * Sorting, parsing and numbers follow the current locale, never a fixed
 * 'pt-BR' (_standards/i18n.md §2). In es, "ñ" is its own letter after "n";
 * in pt-BR it is "n" with an accent, so "ñu" comes before "nz".
 */
describe('locale-aware formatting', () => {
  afterEach(() => {
    overwriteGetLocale(() => baseLocale)
  })

  it('kanban sorts cards with the collation of the current locale', () => {
    overwriteGetLocale(() => 'es')
    const field = makeField({ slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT })
    const rows = [makeRow({ titulo: 'ñu' }), makeRow({ titulo: 'nz' })]
    const sorted = rows.toSorted((a, b) =>
      compareRowsByField(a, b, field, 'asc'),
    )
    expect(sorted.map((row) => row.titulo)).toEqual(['nz', 'ñu'])
  })

  it('calendar breaks ties by title with the collation of the current locale', () => {
    overwriteGetLocale(() => 'es')
    const fields = [
      makeField({ _id: 't', slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT }),
      makeField({
        _id: 's',
        slug: 'data-inicio',
        type: FIELD_TYPE.DATE,
        format: 'yyyy-MM-dd',
      }),
    ]
    const rows = [
      makeRow({ titulo: 'ñu', 'data-inicio': '2026-10-29' }),
      makeRow({ titulo: 'nz', 'data-inicio': '2026-10-29' }),
    ]
    const events = normalizeCalendarEvents(rows, fields)
    expect(events.map((event) => event.title)).toEqual(['nz', 'ñu'])
  })

  it('workspace members sort with the collation of the current locale', () => {
    overwriteGetLocale(() => 'es')
    const members = [
      makeWorkspaceMember({
        _id: 'a',
        user: makeUser({ _id: 'a', name: 'ñu' }),
      }),
      makeWorkspaceMember({
        _id: 'b',
        user: makeUser({ _id: 'b', name: 'nz' }),
      }),
    ]
    expect(filterMembers(members, '', 'asc').map((m) => m._id)).toEqual([
      'b',
      'a',
    ])
  })

  it('the date picker parses month names of the current locale', () => {
    overwriteGetLocale(() => 'en')
    expect(parseDate('05 January 2026', 'dd MMMM yyyy')?.getMonth()).toBe(0)
  })

  it('the rating average uses the decimal separator of the current locale', () => {
    overwriteGetLocale(() => 'en')
    expect(formatRating(4.5)).toBe('4.5')
    overwriteGetLocale(() => baseLocale)
    expect(formatRating(4.5)).toBe('4,5')
  })
})
