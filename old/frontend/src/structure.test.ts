import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const COMMON = join(import.meta.dirname, 'components', 'common')

describe('components/common layout', () => {
  const entries = readdirSync(COMMON, { withFileTypes: true })

  it('holds only piece folders, no loose file at its root', () => {
    const files = entries.filter((entry) => entry.isFile())
    expect(files.map((entry) => entry.name)).toEqual([])
  })

  it('gives every piece an index.ts entry point', () => {
    const missing = entries
      .filter((entry) => entry.isDirectory())
      .filter(
        (entry) => !readdirSync(join(COMMON, entry.name)).includes('index.ts'),
      )
      .map((entry) => entry.name)
    expect(missing).toEqual([])
  })
})
