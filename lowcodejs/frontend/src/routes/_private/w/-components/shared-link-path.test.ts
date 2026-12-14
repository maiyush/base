import { describe, expect, it } from 'vitest'

import { normalizeSplatPath, parseSharedRowPath } from './shared-link-path'

/**
 * The splat becomes `/${rest}` in a redirect. An extra slash at the start changes the
 * meaning of the path from "this origin" to "another host".
 */
describe('normalizeSplatPath', () => {
  it('keeps the common path', () => {
    expect(normalizeSplatPath('tables/clientes')).toBe('tables/clientes')
  })

  it('treats a missing splat as the root', () => {
    expect(normalizeSplatPath(undefined)).toBe('')
  })

  it('eats the leading slash, which would make `//evil.example`', () => {
    expect(normalizeSplatPath('/evil.example')).toBe('evil.example')
    expect(normalizeSplatPath('///evil.example')).toBe('evil.example')
  })

  it('eats the backslash, which the browser normalizes into a slash', () => {
    expect(normalizeSplatPath('\\\\evil.example')).toBe('evil.example')
    expect(normalizeSplatPath('/\\evil.example')).toBe('evil.example')
  })

  it('strips control characters the URL parser drops, which would rebuild `//evil.example`', () => {
    expect(normalizeSplatPath('\t/evil.example/login')).toBe(
      'evil.example/login',
    )
    expect(normalizeSplatPath('\n/evil.example')).toBe('evil.example')
    expect(normalizeSplatPath('\r\n/evil.example')).toBe('evil.example')
    expect(normalizeSplatPath('/\t/evil.example')).toBe('evil.example')
    expect(normalizeSplatPath('\t\\evil.example')).toBe('evil.example')
    expect(normalizeSplatPath(' /evil.example')).toBe('evil.example')
  })

  it('keeps the result same-origin once prefixed with a slash', () => {
    for (const splat of [
      '\t/evil.example',
      '\n\\evil.example',
      '\u0000//evil.example',
    ]) {
      const url = new URL(
        `/${normalizeSplatPath(splat)}`,
        'https://app.example',
      )
      expect(url.origin).toBe('https://app.example')
    }
  })

  it('treats a splat made only of separators as the root', () => {
    expect(normalizeSplatPath('\t/\\ ')).toBe('')
  })
})

/**
 * What the shared link points to: the `<title>` for the crawler comes from it,
 * so a path that is not a record must not become a query.
 */
describe('parseSharedRowPath', () => {
  it('recognizes the record by id and by slug', () => {
    expect(parseSharedRowPath('tables/clientes/row/abc', undefined)).toEqual({
      tableSlug: 'clientes',
      rowId: 'abc',
    })
    expect(parseSharedRowPath('tables/clientes/row', 'abc')).toEqual({
      tableSlug: 'clientes',
      rowId: 'abc',
    })
    expect(parseSharedRowPath('tables/clientes/joao', undefined)).toEqual({
      tableSlug: 'clientes',
      rowSlug: 'joao',
    })
  })

  it('ignores what is not a record', () => {
    expect(parseSharedRowPath('tables/clientes', undefined)).toBeNull()
    expect(parseSharedRowPath('tables/clientes/row', undefined)).toBeNull()
    expect(parseSharedRowPath('tables/clientes/detail', undefined)).toBeNull()
    expect(parseSharedRowPath('tables/clientes/edit', undefined)).toBeNull()
    expect(parseSharedRowPath('tables/clientes/row/create', 'x')).toBeNull()
    expect(parseSharedRowPath('tables/clientes/row/new', undefined)).toBeNull()
    expect(
      parseSharedRowPath('tables/clientes/row/abc/edit', undefined),
    ).toBeNull()
    expect(parseSharedRowPath('users', undefined)).toBeNull()
  })
})
