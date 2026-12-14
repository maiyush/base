import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * The resolver `to` is a `string`, so the compiler does not check whether the route
 * exists: the field log pointed to `/tables/$slug/field/management`, which
 * never existed. Here each target in the file is checked against the routes.
 *
 * Against `src/routes`, and not against `routeTree.gen.ts`: the tree is generated
 * by the build, which in CI runs **after** the tests, and the file is not in
 * git. Read from there, the test passed locally and broke in CI with ENOENT.
 */

const ROUTES_DIR = join(__dirname, '..', 'routes')

/** What is not a route in the file tree: screen pieces, tests, docs, layouts. */
function isRouteFile(name: string): boolean {
  if (!/\.tsx?$/.test(name)) return false
  if (/\.(test|spec)\.tsx?$/.test(name)) return false
  if (/\.lazy\.tsx?$/.test(name)) return false
  if (name.startsWith('-')) return false
  if (/^layout\.tsx?$/.test(name)) return false
  return !name.startsWith('__root')
}

/**
 * URL path of a route file, by the router convention: a folder with a leading
 * `_` is a layout without a segment, `index` is the folder itself, and `[.]`
 * escapes the dot (`robots[.]txt`).
 */
function toUrlPath(file: string): string {
  const parts = relative(ROUTES_DIR, file).split(sep)
  const name = (parts.pop() ?? '').replace(/\.tsx?$/, '')
  const segments = parts.filter((part) => !part.startsWith('_'))
  if (name !== 'index') segments.push(name)
  return '/'.concat(segments.join('/').replace(/\[\.\]/g, '.'))
}

function collectRoutePaths(dir: string, paths: Set<string>): Set<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('-')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectRoutePaths(full, paths)
    else if (isRouteFile(entry.name)) paths.add(toUrlPath(full))
  }
  return paths
}

describe('logger-route', () => {
  it('every target exists among the routes', () => {
    const source = readFileSync(join(__dirname, 'logger-route.ts'), 'utf8')
    const routes = collectRoutePaths(ROUTES_DIR, new Set())

    const targets = [...source.matchAll(/to: '([^']+)'/g)].map(
      (match) => match[1],
    )
    expect(targets.length).toBeGreaterThan(0)

    for (const target of targets) {
      expect(routes.has(target ?? ''), `rota inexistente: ${target}`).toBe(true)
    }
  })
})
