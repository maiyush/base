import { describe, expect, it } from 'vitest'

import { PatternBaseline } from '#scripts/pattern/pattern-check.baseline'
import type { Finding } from '#scripts/pattern/pattern-check.rules'

/**
 * The `pattern:check` baseline: a rule the code does not meet yet (the
 * structural migration zeroes it later) fails only the new occurrence, and the
 * registered count only shrinks.
 */

function finding(file: string, rule: string, line = 1): Finding {
  return { file, line, rule, section: 'backend.md §3', message: 'x' }
}

const REASONS = { 'log-tag': '6.39' }

function rules(findings: ReadonlyArray<Finding>): string[] {
  return findings.map((item) => `${item.rule} ${item.file}`)
}

describe('pattern-check baseline', () => {
  it('the registered count passes; a rule outside the baseline keeps failing', () => {
    const baseline = new PatternBaseline({ 'log-tag': { 'a.ts': 2 } }, REASONS)
    const findings = [
      finding('a.ts', 'log-tag', 3),
      finding('a.ts', 'log-tag', 9),
      finding('b.ts', 'throw-in-use-case'),
    ]
    expect(rules(baseline.apply(findings))).toEqual(['throw-in-use-case b.ts'])
  })

  it('a new occurrence fails, in the baseline file and in a new file', () => {
    const baseline = new PatternBaseline({ 'log-tag': { 'a.ts': 1 } }, REASONS)
    const failed = baseline.apply([
      finding('a.ts', 'log-tag', 3),
      finding('a.ts', 'log-tag', 9),
      finding('c.ts', 'log-tag'),
    ])
    expect(rules(failed)).toEqual([
      'log-tag a.ts',
      'log-tag a.ts',
      'log-tag c.ts',
    ])
  })

  it('a count above the real one fails: the baseline only shrinks', () => {
    const baseline = new PatternBaseline(
      { 'log-tag': { 'a.ts': 2, 'gone.ts': 1 } },
      REASONS,
    )
    expect(rules(baseline.apply([finding('a.ts', 'log-tag')]))).toEqual([
      'baseline-desatualizado a.ts',
      'baseline-desatualizado gone.ts',
    ])
  })

  it('a rule in the baseline without a reason in the config, and an unused reason, fail', () => {
    const baseline = new PatternBaseline(
      { 'kebab-case': { 'x.ts': 1 } },
      { 'log-tag': '6.39' },
    )
    expect(rules(baseline.apply([finding('x.ts', 'kebab-case')]))).toEqual([
      'kebab-case x.ts',
      'baseline-sem-motivo kebab-case',
      'unused-exception log-tag',
    ])
  })

  it('snapshot counts per rule and file and refuses to grow an already registered rule', () => {
    const baseline = new PatternBaseline(
      { 'log-tag': { 'a.ts': 1 } },
      { 'log-tag': '6.39', 'code-500': '6.39' },
    )
    const result = baseline.snapshot([
      finding('a.ts', 'log-tag'),
      finding('a.ts', 'log-tag'),
      finding('b.ts', 'code-500'),
      finding('b.ts', 'kebab-case'),
    ])
    expect(rules(result.growth)).toEqual(['log-tag a.ts', 'log-tag a.ts'])
    expect(result.counts).toEqual({
      'code-500': { 'b.ts': 1 },
      'log-tag': { 'a.ts': 2 },
    })
  })

  it('reads the baseline JSON and refuses a wrong shape', () => {
    expect(PatternBaseline.parse({ r: { 'a.ts': 2 } })).toEqual({
      r: { 'a.ts': 2 },
    })
    expect(() => PatternBaseline.parse({ r: { 'a.ts': '2' } })).toThrow()
    expect(() => PatternBaseline.parse([])).toThrow()
  })
})
