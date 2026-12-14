import { access, copyFile, mkdir } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

import { fixImportsPlugin } from 'esbuild-fix-imports-plugin'
import { glob } from 'glob'
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: [
    'app/**/*.ts',
    'bin/**/*.ts',
    'commands/**/*.ts',
    'config/**/*.ts',
    'database/**/*.ts',
    'start/**/*.ts',
    // A spec is not an artifact: it went into `build/` with `import ... from 'vitest'`.
    '!**/*.spec.ts',
    // Neither is a test helper: `helpers.import.ts` imports `vitest` and
    // `supertest`, which are development dependencies.
    '!**/test/**',
    // An entity factory is test-only (`architecture.md` §3).
    '!database/factories/**',
    // Development seeder (creates an ADMINISTRATOR and deletes `*@demo.com`): it must
    // not exist in the production image, even if nobody calls it.
    '!database/seeders/dev/**',
  ],
  ignoreWatch: ['node_modules'],
  outDir: 'build',
  target: 'es2024',
  format: ['esm'],
  bundle: false,
  clean: true,
  esbuildPlugins: [fixImportsPlugin()],
  banner: {
    js: "import 'reflect-metadata';",
  },
  async onSuccess(): Promise<void> {
    const patterns: ReadonlyArray<{ pattern: string; label: string }> = [
      { pattern: 'app/extensions/**/manifest.json', label: 'manifest.json' },
      // `package.json#imports` resolves the build's `#core/*`: without it in
      // `build/`, `node build/bin/server.js` would walk up to the outer package.json,
      // whose `default` points to the same relative path.
      { pattern: 'package.json', label: 'package.json' },
      { pattern: 'resources/templates/**/*.ejs', label: 'template.ejs' },
      // The `#core/i18n` messages, read from the cwd on boot like the templates.
      { pattern: 'resources/lang/**/*.json', label: 'lang.json' },
      { pattern: 'scripts/**/*.sh', label: '*.sh' },
    ]

    for (const { pattern, label } of patterns) {
      const matches = await glob(pattern)
      for (const src of matches) {
        const dst = join('build', src)
        await mkdir(dirname(dst), { recursive: true })
        await copyFile(src, dst)
      }
      process.stdout.write(
        `[tsup:onSuccess] copied ${matches.length} ${label} -> build/\n`,
      )
    }

    // The theme templates live at the repository root (`templates/`), outside
    // the API package. They go to `build/templates/`, which the image copies whole
    // to `/app/templates`: where the scanner looks without `TEMPLATES_DIR`. The
    // README is documentation, not a template.
    const templates = await glob('../templates/**/*', {
      nodir: true,
      ignore: ['../templates/README.md'],
    })
    for (const src of templates) {
      const dst = join('build', 'templates', relative('../templates', src))
      await mkdir(dirname(dst), { recursive: true })
      await copyFile(src, dst)
    }
    process.stdout.write(
      `[tsup:onSuccess] copied ${templates.length} template file(s) -> build/templates/\n`,
    )

    const storageDir = join(process.cwd(), '_storage')
    const defaultLogos = ['logo-small.webp', 'logo-large.webp']

    let copied = 0
    for (const filename of defaultLogos) {
      const src = join('resources/templates/images', filename)
      const dst = join(storageDir, filename)
      try {
        await access(dst)
      } catch {
        await mkdir(storageDir, { recursive: true })
        await copyFile(src, dst)
        copied++
      }
    }
    process.stdout.write(
      `[tsup:onSuccess] ${copied} logo(s) copiada(s) para _storage/ (${defaultLogos.length - copied} já existiam)\n`,
    )
  },
})
