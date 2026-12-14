import { describe, expect, it } from 'vitest'

import { PHASE_LABELS, importBar } from './import-progress'

const progress = {
  job_id: 'j',
  phase: 'rows' as const,
  processed: 50,
  total: 100,
  current_table: null,
  failed: 0,
}

describe('importBar', () => {
  it('without an event, follows the time floor and the label by percentage', () => {
    expect(importBar(0, null, false)).toEqual({
      percent: 0,
      label: PHASE_LABELS.structure(),
    })
  })

  it('with an event, uses the real progress and the phase label', () => {
    const bar = importBar(0, progress, false)
    expect(bar.percent).toBe(48)
    expect(bar.label).toBe(PHASE_LABELS.rows())
  })

  it('caps at 96% until done, and done goes to 100%', () => {
    expect(importBar(10 ** 9, null, false).percent).toBeLessThanOrEqual(96)
    expect(importBar(0, progress, true)).toEqual({
      percent: 100,
      label: 'Concluído',
    })
  })
})
