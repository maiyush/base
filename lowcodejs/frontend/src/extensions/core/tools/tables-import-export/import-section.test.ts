import { afterEach, describe, expect, it } from 'vitest'

import { baseLocale, overwriteGetLocale } from '#/paraglide/runtime.js'

import { summarizeFile } from './import-section'

/**
 * A data-only file exported before `tableSlug` has no identity: the summary
 * says so in the current locale and flags it, without a translated text
 * standing in for the slug (_standards/i18n.md §2).
 */
describe('summarizeFile', () => {
  afterEach(() => {
    overwriteGetLocale(() => baseLocale)
  })

  it('flags the missing slug and names it in the current locale', () => {
    overwriteGetLocale(() => 'en')
    const summary = summarizeFile({
      header: { platform: 'lowcodejs', exportType: 'data' },
      tables: [{ data: { totalRows: 3 } }],
      menus: [],
    })
    expect(summary.tables).toEqual([
      { name: 'Not provided', slug: '', slugMissing: true, rows: 3 },
    ])
  })

  it('keeps the slug of the package when there is one', () => {
    const summary = summarizeFile({
      header: { platform: 'lowcodejs', exportType: 'data' },
      tables: [{ tableSlug: 'clientes', tableName: 'Clientes' }],
      menus: [],
    })
    expect(summary.tables).toEqual([
      { name: 'Clientes', slug: 'clientes', slugMissing: false, rows: 0 },
    ])
  })
})
