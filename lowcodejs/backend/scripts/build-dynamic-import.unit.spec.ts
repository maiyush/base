import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Build guard-rail (`tsup.config.ts`): it stays in `scripts/` with the other
 * tree checks, and reads the folders from the backend root.
 *
 * tsup does not rewrite a specifier inside `import()`, and the production
 * build loads the literal text. A `tsconfig` alias there already brought the
 * container down on boot with `ERR_MODULE_NOT_FOUND` — in the seeder, in the Postgres sync
 * and in every script that calls `openStandaloneClientFromEnv()` — without any
 * suite seeing it, because none runs `build/`.
 *
 * Today the aliases are the `#x/*` of `package.json#imports`, which Node resolves
 * at runtime and tsup copies to `build/`; `import('#start/env')` works on
 * both sides. What still breaks is the relative path without an extension: the
 * `esbuild-fix-imports-plugin` only completes the extension of static imports, and
 * the dynamic one must carry an explicit `.js`.
 */
const ROOTS = ['app', 'bin', 'config', 'database', 'start']
const DYNAMIC_RELATIVE_WITHOUT_EXT =
  /import\(\s*['"](\.\.?\/[^'"]*?)(?<!\.js|\.json)['"]\s*\)/

async function sourceFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true })
  return entries
    .map(String)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .map((file) => join(root, file))
}

describe('dynamic import() in the code that goes into the build', () => {
  it('never uses a relative path without an extension', async () => {
    const offenders: string[] = []
    for (const root of ROOTS) {
      for (const file of await sourceFiles(root)) {
        const source = await readFile(file, 'utf8')
        const relative = DYNAMIC_RELATIVE_WITHOUT_EXT.exec(source)
        if (relative) offenders.push(`${file}: ${relative[1]} sem .js`)
      }
    }
    expect(offenders).toEqual([])
  })
})
