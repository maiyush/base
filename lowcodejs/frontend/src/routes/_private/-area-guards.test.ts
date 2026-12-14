import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const PRIVATE = import.meta.dirname

/**
 * Areas whose whole access depends on a capability (or on a privileged
 * account). The guard lives in the area `layout.tsx`, never repeated in each
 * child route (`_standards/frontend.md` §3.4): a new route is born protected by
 * being in the right folder.
 */
const AREAS = [
  'error-logs',
  'extensions',
  'groups',
  'logs',
  'menus',
  'settings',
  'tools',
  'users',
  'workspaces',
] as const

const GUARD = /\brequire(AreaCapability|Privileged)\(/

function routeFiles(dir: string): Array<string> {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => !file.split('/').some((part) => part.startsWith('-')))
    .filter((file) => file !== 'layout.tsx')
}

describe('capability guard per area', () => {
  it.each(AREAS)('%s/layout.tsx declares the guard', (area) => {
    const source = readFileSync(join(PRIVATE, area, 'layout.tsx'), 'utf8')
    expect(source).toMatch(/beforeLoad/)
    expect(source).toMatch(GUARD)
  })

  it.each(AREAS)('%s: no child route repeats the guard', (area) => {
    const dir = join(PRIVATE, area)
    const repeated = routeFiles(dir).filter((file) =>
      GUARD.test(readFileSync(join(dir, file), 'utf8')),
    )
    expect(repeated).toEqual([])
  })
})
