import 'reflect-metadata'

import { format } from 'node:util'
import path from 'path'

import { glob } from 'glob'

import { DiRegistry } from '#core/di-registry'
import { ModuleScan } from '#core/module-scan'
import { TenantScope } from '#core/tenant-scope'
import { Database } from '#repositories/shared/database'
import { ModelIndexes } from '#repositories/shared/ensure-indexes'

// A seeder runs on every boot, so it is idempotent through upsert: `$set` on what the
// code owns (metadata), `$setOnInsert` on what the user customizes (a group's
// permissions). The MASTER account has no seed: it is born in the Setup Wizard.
// The numeric prefix is the order; a name outside the pattern aborts before running.
const FILENAME_PATTERN = /^\d{10,}-[a-z0-9-]+\.seed\.(ts|js)$/

class Main {
  static async discoverSeeders(): Promise<string[]> {
    const base = process.cwd().replace(/\\/g, '/')
    const [ts, js] = await Promise.all([
      glob(base + '/database/seeders/*.seed.ts'),
      glob(base + '/database/seeders/*.seed.js'),
    ])
    return [...ts, ...js].sort((a, b) => a.localeCompare(b))
  }

  static validateFilenames(paths: readonly string[]): void {
    const invalid: string[] = []
    for (const fullPath of paths) {
      const filename = path.basename(fullPath)
      if (!FILENAME_PATTERN.test(filename)) {
        invalid.push(filename)
      }
    }
    if (invalid.length > 0) {
      throw new Error(
        `Seeders com nome fora do padrão '<timestamp>-<nome>.seed.(ts|js)':\n` +
          invalid.map((name) => `  - ${name}`).join('\n'),
      )
    }
  }

  /** The `default` of a `*.seed.ts`: the function that seeds. */
  static isSeeder(value: unknown): value is () => Promise<void> {
    return typeof value === 'function'
  }

  static async runSeeders(started: number): Promise<void> {
    const seeders = await Main.discoverSeeders()
    Main.validateFilenames(seeders)

    let ok = 0

    for (const seederPath of seeders) {
      try {
        const { default: run } = await ModuleScan.importModule(seederPath)
        if (!Main.isSeeder(run)) {
          throw new Error(`${path.basename(seederPath)} nao exporta um default`)
        }
        await run()
        ok++
      } catch (err) {
        process.stderr.write(
          `${format(`  ✗ ${path.basename(seederPath)} falhou`)}\n`,
        )
        process.stderr.write(`${format(err)}\n`)
        throw err
      }
    }

    const elapsed = Date.now() - started
    process.stdout.write(
      `${format(`✓ ${ok}/${seeders.length} seeders em ${elapsed}ms`)}\n`,
    )
  }

  static async seed(): Promise<void> {
    const started = Date.now()
    const { client, systemName } = await Database.openStandaloneClientFromEnv()
    // The seeders resolve services and stores through the container, like the kernel.
    await DiRegistry.registerDependencies()
    // And the indexes, like the kernel on onReady: the users' unique email
    // must exist before the first upsert, not only after the first boot.
    await ModelIndexes.ensureRegisteredIndexes(client.db(systemName))
    try {
      // A seeder operates the whole installation, not one workspace. Without explicitly
      // waiving the scope, any scoped model it touches throws.
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        Main.runSeeders(started),
      )
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

try {
  await Main.seed()
} catch (error) {
  // A failure before any seeder (client, DI container) must also
  // show up: silently, the container restarted in a loop without saying why.
  process.stderr.write(`${format('[seed][error]:', error)}\n`)
  process.exit(1)
}
