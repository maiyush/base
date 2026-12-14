import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * A sensitive form (sign-in, sign-up, password) has `method="post"`: before
 * hydration, the native submit does not put the password in the query string
 * (`_standards/frontend.md` §4).
 */
describe('authentication forms', () => {
  const dir = import.meta.dirname
  const files = readdirSync(dir).filter(
    (name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'),
  )

  it('every <form> has method="post"', () => {
    const missing = files.flatMap((name) => {
      const source = readFileSync(join(dir, name), 'utf8')
      const forms = source.match(/<form\b[^>]*>/g) ?? []
      return forms
        .filter((tag) => !tag.includes('method="post"'))
        .map(() => name)
    })

    expect(files.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })
})
