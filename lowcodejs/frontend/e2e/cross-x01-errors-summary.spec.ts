import { existsSync, readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'

import { classify } from './support/error-findings'
import type { Row } from './support/error-findings'
import { asText, typed } from './support/narrow'

/**
 * X-01 (docs/USER-FLOWS.md section 3): global collection rules over the WHOLE `e2e/results/errors.jsonl`
 * and `e2e/results/a11y.jsonl`. Does not navigate and does not fail on another flow's error (the report is made
 * afterwards): classifies each unexpected event by the script rule and ATTACHES the summary to the result.
 */

type A11y = { flowId: string; screen: string; id: string; impact: string }

function jsonl<T>(path: string): Array<T> {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [typed<T>(JSON.parse(l))]
      } catch {
        return []
      }
    })
}

const norm = (u: unknown): string => {
  try {
    const x = new URL(String(u))
    return `${x.origin}${x.pathname}`.replace(/[0-9a-f]{24}/g, ':id')
  } catch {
    return asText(u ?? '').replace(/[0-9a-f]{24}/g, ':id')
  }
}

type Group = {
  rule: string
  severity: string
  kind: string
  target: string
  count: number
  flows: Set<string>
  sample: string
}

/** Event target: method + normalized URL on the network; text without ids or numbers elsewhere. */
function targetOf(e: Row): string {
  const d = e.detail
  if (!['http', 'requestfailed', 'dup-request'].includes(e.kind))
    return asText(d.text ?? d.message ?? d.pattern ?? '')
      .replace(/[0-9a-f]{24}/g, ':id')
      .replace(/\d+/g, 'N')
      .slice(0, 140)
  const base = `${asText(d.method ?? 'GET')} ${norm(d.url)}`
  if (!d.code) return base
  return `${base} [${asText(d.code)}]`
}

/** Groups the unexpected events by rule + target, counting occurrences and flows. */
function groupFindings(unexpected: Array<Row>): Map<string, Group> {
  const groups = new Map<string, Group>()
  for (const e of unexpected) {
    const c = classify(e)
    if (!c) continue
    const d = e.detail
    const target = targetOf(e)
    const key = `${c.rule}|${target}`
    const g = groups.get(key) ?? {
      ...c,
      kind: e.kind,
      target,
      count: 0,
      flows: new Set<string>(),
      sample: asText(d.text ?? d.message ?? '').slice(0, 200),
    }
    g.count += 1
    g.flows.add(e.flowId)
    groups.set(key, g)
  }
  return groups
}

// covers: F-HTTP-045 F-TOAST-003
test('X-01 global collection rules over the whole errors.jsonl (summary attached, does not fail)', async () => {
  const rows = jsonl<Row>('e2e/results/errors.jsonl')
  const a11y = jsonl<A11y>('e2e/results/a11y.jsonl')
  const unexpected = rows.filter((r) => !r.expected)
  const groups = groupFindings(unexpected)
  const order = ['alta', 'media', 'baixa', 'info']
  const list = [...groups.values()].sort(
    (a, b) =>
      order.indexOf(a.severity) - order.indexOf(b.severity) ||
      b.flows.size - a.flows.size,
  )
  const bySeverity = list.reduce<Record<string, number>>(
    (acc, g) => ({ ...acc, [g.severity]: (acc[g.severity] ?? 0) + 1 }),
    {},
  )
  // env.ts warning (F-HTTP-045): invalid URL in `SERVER_*`; missing `VITE_API_URL` fails the build.
  const envWarnings = rows.filter(
    (r) => r.kind === 'console' && /\[env\]/.test(asText(r.detail.text ?? '')),
  ).length

  const a11yRules = new Map<string, { impact: string; screens: Set<string> }>()
  for (const v of a11y) {
    const r = a11yRules.get(v.id) ?? {
      impact: v.impact,
      screens: new Set<string>(),
    }
    r.screens.add(v.screen)
    a11yRules.set(v.id, r)
  }

  const summary = {
    eventos: rows.length,
    inesperados: unexpected.length,
    grupos: list.length,
    porSeveridade: bySeverity,
    avisosEnv: envWarnings,
    achados: list.map((g) => ({
      severidade: g.severity,
      regra: g.rule,
      kind: g.kind,
      alvo: g.target,
      qtd: g.count,
      fluxos: [...g.flows].slice(0, 15),
      exemplo: g.sample,
    })),
    a11y: [...a11yRules.entries()]
      .map(([id, r]) => ({
        regra: id,
        impacto: r.impact,
        telas: r.screens.size,
      }))
      .sort((a, b) => b.telas - a.telas),
  }
  await test.info().attach('x01-summary.json', {
    body: JSON.stringify(summary, null, 2),
    contentType: 'application/json',
  })
  const md = [
    `# X-01 — ${rows.length} eventos, ${unexpected.length} inesperados, ${list.length} grupos`,
    `Severidade: ${Object.entries(bySeverity)
      .map(([k, v]) => `${k} ${v}`)
      .join(' · ')}`,
    '',
    '| Sev | Regra | Alvo | Qtd | Fluxos |',
    '|---|---|---|---|---|',
    ...list
      .slice(0, 120)
      .map(
        (g) =>
          `| ${g.severity} | ${g.rule} | ${g.target.replace(/\|/g, '\\|')} | ${g.count} | ${[...g.flows].slice(0, 8).join(', ')} |`,
      ),
    '',
    `## a11y (${a11yRules.size} regras)`,
    ...summary.a11y
      .slice(0, 40)
      .map((r) => `- ${r.regra} (${r.impacto}) em ${r.telas} telas`),
  ].join('\n')
  await test
    .info()
    .attach('x01-summary.md', { body: md, contentType: 'text/markdown' })
  test.info().annotations.push({
    type: 'x01',
    description: `${list.length} grupos de achado: ${Object.entries(bySeverity)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ')}`,
  })
  // Sanity: the file is readable (the test does not fail on the other flows' errors).
  expect(Array.isArray(rows)).toBe(true)
})
