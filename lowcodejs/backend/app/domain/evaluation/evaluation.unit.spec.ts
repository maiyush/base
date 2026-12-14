import { describe, expect, it } from 'vitest'

import { Evaluation } from './evaluation.entity'

describe('Evaluation', () => {
  it('is born with the given user and value', () => {
    const evaluation = Evaluation.create({
      id: 'evaluation-1',
      user: 'user-1',
      value: 4,
    })

    expect(evaluation.id).toBe('evaluation-1')
    expect(evaluation.snapshot()).toEqual({
      id: 'evaluation-1',
      user: 'user-1',
      value: 4,
    })
  })

  it('restore keeps the stored state', () => {
    const evaluation = Evaluation.restore({
      id: 'evaluation-1',
      user: 'user-1',
      value: 0,
    })

    expect(evaluation.snapshot()).toEqual({
      id: 'evaluation-1',
      user: 'user-1',
      value: 0,
    })
  })

  it('snapshot is a copy', () => {
    const evaluation = Evaluation.create({
      id: 'evaluation-1',
      user: 'user-1',
      value: 2,
    })
    const state = { ...evaluation.snapshot(), value: 5 }

    expect(state.value).toBe(5)
    expect(evaluation.snapshot().value).toBe(2)
  })
})
