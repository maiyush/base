/**
 * Run summary for the report (docs/USER-FLOWS.md 0.6 and 0.10):
 * - groups `e2e/results/errors.jsonl` (without the `expected: true` ones) by kind + status + code + normalized
 *   url (ObjectId -> :id), with count and flows;
 * - reads `e2e/results/report.json` (run with `--reporter=json` and
 *   `PLAYWRIGHT_JSON_OUTPUT_FILE=e2e/results/report.json`): per test, the final status;
 * - summarizes `e2e/results/a11y.jsonl` per axe rule.
 *
 * Usage: `node --experimental-strip-types support/summarize-errors.ts [results-folder]`.
 * Writes `<folder>/summary.json` and prints a short summary.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { format, stripVTControlCharacters } from 'node:util'

import { asText, typed } from './narrow'

const DIR = process.argv[2] ?? 'e2e/results'

type Row = Record<string, unknown> & {
  flowId: string
  kind: string
  detail: Record<string, unknown>
  expected: boolean
  url: string
}

function jsonl<T>(file: string): Array<T> {
  const path = join(DIR, file)
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => typed<T>(JSON.parse(l)))
}

const norm = (u: unknown): string => {
  try {
    const url = new URL(String(u))
    return `${url.origin}${url.pathname}`
      .replace(/[0-9a-f]{24}/g, ':id')
      .replace(/\/\d+(?=\/|$)/g, '/:n')
  } catch {
    return asText(u ?? '').replace(/[0-9a-f]{24}/g, ':id')
  }
}

// ---------------------------------------------------------------- errors
const errors = jsonl<Row>('errors.jsonl').filter((e) => !e.expected)
type Group = {
  key: string
  kind: string
  status?: unknown
  code?: unknown
  target: string
  sample: string
  count: number
  flows: Array<string>
  projects: Array<string>
}
const groups = new Map<string, Group>()
for (const e of errors) {
  const d = e.detail
  let target: string
  let sample: string
  if (
    e.kind === 'http' ||
    e.kind === 'requestfailed' ||
    e.kind === 'dup-request'
  ) {
    target = `${asText(d.method ?? 'GET')} ${norm(d.url)}`
    sample = asText(d.message ?? d.errorText ?? '')
  } else if (e.kind === 'console' || e.kind === 'hydration') {
    sample = asText(d.text ?? '').slice(0, 200)
    target = sample
      .replace(/[0-9a-f]{24}/g, ':id')
      .replace(/\d+/g, 'N')
      .slice(0, 120)
  } else if (e.kind === 'pageerror') {
    sample = asText(d.message ?? '').slice(0, 200)
    target = sample.slice(0, 120)
  } else {
    sample = asText(d.text ?? d.pattern ?? '').slice(0, 200)
    target = `${sample.slice(0, 80)} @ ${norm(e.url)}`
  }
  const key = [
    e.kind,
    asText(d.status ?? ''),
    asText(d.code ?? ''),
    target,
  ].join(' | ')
  const g = groups.get(key) ?? {
    key,
    kind: e.kind,
    status: d.status,
    code: d.code,
    target,
    sample,
    count: 0,
    flows: [],
    projects: [],
  }
  g.count += 1
  if (!g.flows.includes(e.flowId)) g.flows.push(e.flowId)
  const proj = asText(e.project ?? '')
  if (!g.projects.includes(proj)) g.projects.push(proj)
  groups.set(key, g)
}
const errorGroups = [...groups.values()].sort(
  (a, b) => b.flows.length - a.flows.length || b.count - a.count,
)

// ---------------------------------------------------------------- report.json
type Result = {
  status: string
  retry: number
  errors?: Array<{ message?: string }>
}
type Spec = {
  title: string
  file: string
  line: number
  tests: Array<{ projectName: string; status: string; results: Array<Result> }>
}
type Suite = {
  title: string
  file?: string
  specs?: Array<Spec>
  suites?: Array<Suite>
}
const tests: Array<{
  title: string
  file: string
  line: number
  project: string
  outcome: string
  firstError: string
}> = []
const reportPath = join(DIR, 'report.json')
if (existsSync(reportPath)) {
  const report = typed<{ suites: Array<Suite> }>(
    JSON.parse(readFileSync(reportPath, 'utf8')),
  )
  const walk = (s: Suite): void => {
    for (const sp of s.specs ?? [])
      for (const t of sp.tests) {
        const last = t.results[t.results.length - 1]
        const failedFirst =
          t.results.length > 1 && t.results[0]?.status !== 'passed'
        let outcome = last?.status ?? 'skipped'
        if (outcome === 'passed' && failedFirst) outcome = 'flaky'
        if (t.status === 'skipped') outcome = 'skipped'
        const firstError = (
          t.results.find((r) => r.status !== 'passed')?.errors ?? []
        )
          .map((e) => stripVTControlCharacters(e.message ?? '').split('\n')[0])
          .join(' / ')
          .slice(0, 300)
        tests.push({
          title: sp.title,
          file: sp.file,
          line: sp.line,
          project: t.projectName,
          outcome,
          firstError,
        })
      }
    for (const c of s.suites ?? []) walk(c)
  }
  for (const s of report.suites) walk(s)
}
const byOutcome = tests.reduce<Record<string, number>>(
  (acc, t) => ({ ...acc, [t.outcome]: (acc[t.outcome] ?? 0) + 1 }),
  {},
)

// ---------------------------------------------------------------- a11y
type A11y = {
  flowId: string
  screen: string
  id: string
  impact: string
  help: string
}
const a11y = jsonl<A11y>('a11y.jsonl')
const rules = new Map<
  string,
  {
    id: string
    impact: string
    help: string
    screens: Array<string>
    count: number
  }
>()
for (const v of a11y) {
  const r = rules.get(v.id) ?? {
    id: v.id,
    impact: v.impact,
    help: v.help,
    screens: [],
    count: 0,
  }
  r.count += 1
  if (!r.screens.includes(v.screen)) r.screens.push(v.screen)
  rules.set(v.id, r)
}
const a11yRules = [...rules.values()].sort(
  (a, b) => b.screens.length - a.screens.length,
)

writeFileSync(
  join(DIR, 'summary.json'),
  JSON.stringify({ byOutcome, tests, errorGroups, a11yRules }, null, 2),
)
// Command line script: writes to stdout, never to `console`
// (_standards/tooling.md §4.1, `no-console`).
const report = [
  format('testes:', byOutcome),
  `grupos de erro inesperado: ${errorGroups.length} (de ${errors.length} eventos)`,
  ...errorGroups
    .slice(0, 40)
    .map(
      (g) =>
        `- [${[g.kind, g.status, g.code].filter(Boolean).join(' ')}] ${g.target} x${g.count} :: ${g.flows.slice(0, 8).join(',')}`,
    ),
  `a11y: ${a11yRules.length} regras`,
  ...a11yRules
    .slice(0, 15)
    .map((r) => `- ${r.id} (${r.impact}) em ${r.screens.length} telas`),
]
process.stdout.write(`${report.join('\n')}\n`)
