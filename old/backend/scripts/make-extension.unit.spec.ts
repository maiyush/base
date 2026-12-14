import { execFileSync } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'

import { check, resolveConfig } from 'prettier'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { PatternCheck } from './pattern/pattern-check.rules'
import { PATTERN_CONFIG } from './pattern-check.config'

/**
 * `make:extension` (6.102) generates the backend as a vertical slice, like the
 * extensions migrated in 6.33: `<recurso>/create/` with controller, use-case,
 * unit and e2e; validator at the root; model in `models/`; repository with contract,
 * Mongo and memory. Generates into a temp dir (`--root`) and checks the tree, the
 * `pattern:check` and the Prettier of what came out.
 */
const SCRIPT = join(import.meta.dirname, 'make-extension.mjs')
const BACKEND = join(import.meta.dirname, '..')

const CASES = [
  { type: 'module', folder: 'modules', id: 'extensao-de-quadro-grande' },
  { type: 'plugin', folder: 'plugins', id: 'hello-plug' },
  { type: 'tool', folder: 'tools', id: 'merge-tables' },
] as const

let root = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'make-extension-'))
  for (const item of CASES) {
    execFileSync(process.execPath, [
      SCRIPT,
      '--yes',
      '--root',
      root,
      '--type',
      item.type,
      '--pkg',
      'apps',
      '--id',
      item.id,
      '--with-backend',
      '--resource',
      'entries',
    ])
  }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function filesOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'),
    )
    .sort()
}

describe.each(CASES)('make:extension --type $type', (item) => {
  const extension = (): string =>
    join(root, 'backend', 'app', 'extensions', 'apps', item.folder, item.id)

  it('generates the vertical slice with a contract, Mongo and memory repository', async () => {
    const entity = `${item.id}-entry`
    expect(await filesOf(extension())).toEqual(
      [
        'entries/create/create.controller.ts',
        'entries/create/create.e2e.spec.ts',
        'entries/create/create.unit.spec.ts',
        'entries/create/create.use-case.ts',
        'manifest.json',
        `models/${entity}.ts`,
        'openapi.ts',
        `repositories/${entity}/${entity}.memory.repository.ts`,
        `repositories/${entity}/${entity}.mongo.repository.ts`,
        `repositories/${entity}/${entity}.repository.ts`,
        `${item.id}.validator.ts`,
      ].sort(),
    )
  })

  it('passes the backend pattern:check and Prettier', async () => {
    const backend = join(root, 'backend')
    const paths = (await filesOf(extension())).filter((path) =>
      path.endsWith('.ts'),
    )
    const sources = await Promise.all(
      paths.map(async (path) => ({
        path: relative(backend, join(extension(), path)).split(sep).join('/'),
        content: await readFile(join(extension(), path), 'utf-8'),
      })),
    )

    const findings = new PatternCheck(sources, PATTERN_CONFIG, [])
      .run()
      .filter((finding) => finding.file.startsWith('app/extensions/'))
      // The type boundary list names files of the whole tree; this run sees
      // only the generated extension.
      .filter((finding) => finding.rule !== 'stale-type-boundary')
    expect(findings).toEqual([])

    const options = await resolveConfig(join(BACKEND, 'app', 'x.ts'))
    const unformatted: string[] = []
    for (const source of sources) {
      const formatted = await check(source.content, {
        ...options,
        filepath: source.path,
      })
      if (!formatted) unformatted.push(source.path)
    }
    expect(unformatted).toEqual([])
  })
})
