/**
 * `pnpm pattern:check` (`_standards/backend.md` §10, `architecture.md` §6).
 *
 * Fails what ESLint does not reach because it depends on *where* the file is:
 * the tree and the names of `architecture.md` §3, the arrow between layers, the
 * use-case body, the soft delete filter and the ENV reader. The rules live in
 * `scripts/pattern/pattern-check.rules.ts`; the project configuration, in
 * `scripts/pattern-check.config.ts` (`architecture.md` §6).
 *
 * A rule the structural migration still has to zero goes through the baseline that only
 * shrinks (`scripts/pattern/pattern-check.baseline.ts`): counts in
 * `scripts/pattern-check.baseline.json`, reason in the config. A new occurrence
 * fails; `pnpm pattern:check --write-baseline` writes the smaller count.
 *
 * Output in the guard-rails' single format: each finding is
 * `{ file, line, rule, section, message }`, grouped by `section`; exits 1 if
 * there is a finding, 0 otherwise.
 */
import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

import { FindFiles } from './lib/find-files'
import {
  type BaselineCounts,
  PatternBaseline,
} from './pattern/pattern-check.baseline'
import {
  type Finding,
  PatternCheck,
  type SourceFile,
} from './pattern/pattern-check.rules'
import { PATTERN_CONFIG } from './pattern-check.config'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

const ROOTS = ['app', 'start', 'config', 'database', 'bin', 'tests'] as const

async function readSources(): Promise<SourceFile[]> {
  const root = process.cwd()
  const sources: SourceFile[] = []
  for (const dir of ROOTS) {
    const paths = await FindFiles.findFiles(join(root, dir), (name) =>
      name.endsWith('.ts'),
    )
    for (const path of paths) {
      sources.push({
        path: relative(root, path).split(sep).join('/'),
        content: await readFile(path, 'utf-8'),
      })
    }
  }
  return sources
}

/**
 * The `.ts` of the `shared/` package and of the frontend (`architecture.md` §6: the check
 * enforces the whole tree), for the configured `z` and the frontend
 * health-check. Path relative to the backend, like the others.
 */
async function readWorkspace(): Promise<SourceFile[]> {
  const backend = process.cwd()
  const sources: SourceFile[] = []
  for (const dir of ['../shared/src', '../frontend/src']) {
    const paths = await FindFiles.findFiles(join(backend, dir), (name) =>
      name.endsWith('.ts'),
    )
    for (const path of paths) {
      sources.push({
        path: relative(backend, path).split(sep).join('/'),
        content: await readFile(path, 'utf-8'),
      })
    }
  }
  return sources
}

/** Folders that are neither code nor project infra: dependency, output and the ruler's copy. */
const OUTSIDE = new Set([
  'node_modules',
  '.git',
  '.output',
  'dist',
  'build',
  '_standards',
  '_doc-lib',
  '.claude',
  '.specs',
])
const INFRA_FILE =
  /^(?:Dockerfile.*|.*\.(?:ya?ml|sh|mjs|js|tsx|env\.example)|\.env\.example)$/

/**
 * Infra and code of the whole repository that the backend `.ts` reader does not
 * see (Dockerfile, compose, workflow, shell, frontend), for the MinIO rule
 * (`tooling.md` §8.4). Path relative to the backend, like the others.
 */
async function readInfra(): Promise<SourceFile[]> {
  const backend = process.cwd()
  const repository = join(backend, '..')
  const entries = await readdir(repository, {
    recursive: true,
    withFileTypes: true,
  })
  const sources: SourceFile[] = []
  for (const entry of entries) {
    if (!entry.isFile() || !INFRA_FILE.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    const parts = relative(repository, path).split(sep)
    if (parts.some((part) => OUTSIDE.has(part))) continue
    sources.push({
      path: relative(backend, path).split(sep).join('/'),
      content: await readFile(path, 'utf-8'),
    })
  }
  return sources
}

/**
 * The tracked entries of the backend root (`git ls-files`), so a local `.env`
 * or `build/` is not a finding. Without git the root rule has nothing to read.
 */
function readRootEntries(): string[] {
  try {
    const tracked = execFileSync('git', ['ls-files', '-z'], {
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
    })
    const entries = tracked
      .split('\0')
      .filter(Boolean)
      .map((path) => path.split('/')[0] ?? path)
    return [...new Set(entries)]
  } catch {
    return []
  }
}

function report(findings: ReadonlyArray<Finding>): void {
  const bySection = Map.groupBy(findings, (finding) => finding.section)
  for (const [section, items] of [...bySection].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    writeErr(`\n${section} (${items.length})`)
    for (const item of items) {
      writeErr(`  ${item.file}:${item.line} [${item.rule}] ${item.message}`)
    }
  }
}

const BASELINE_PATH = join(process.cwd(), 'scripts/pattern-check.baseline.json')

async function readBaseline(): Promise<BaselineCounts> {
  try {
    return PatternBaseline.parse(
      JSON.parse(await readFile(BASELINE_PATH, 'utf-8')),
    )
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return {}
    throw error
  }
}

const baseline = new PatternBaseline(
  await readBaseline(),
  PATTERN_CONFIG.baseline,
)
const all = new PatternCheck(
  [
    ...(await readSources()),
    ...(await readWorkspace()),
    ...(await readInfra()),
  ],
  PATTERN_CONFIG,
  readRootEntries(),
).run()

// `--write-baseline`: writes the current counts. An already registered rule only
// shrinks; a new rule (with a reason in the config) comes in with its whole count.
if (process.argv.includes('--write-baseline')) {
  const { counts, growth } = baseline.snapshot(all)
  if (growth.length > 0) {
    report(growth)
    writeErr(
      `\n${growth.length} ocorrencia(s) nova(s): o baseline so encolhe; corrija antes de gravar.`,
    )
    process.exit(1)
  }
  await writeFile(BASELINE_PATH, `${JSON.stringify(counts, null, 2)}\n`)
  writeOut(
    `✓ [pattern] baseline gravado em ${relative(process.cwd(), BASELINE_PATH)}.`,
  )
  process.exit(0)
}

const findings = baseline.apply(all)

if (findings.length > 0) {
  report(findings)
  writeErr(`\n${findings.length} achado(s) do pattern:check.`)
  process.exit(1)
}

writeOut('✓ [pattern] arvore, nomes, camadas e ENV conforme a regua.')
