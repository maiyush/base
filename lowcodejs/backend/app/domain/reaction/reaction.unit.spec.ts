import { REACTION_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { Reaction } from './reaction.entity'

describe('Reaction', () => {
  it('is born with the given user and type', () => {
    const reaction = Reaction.create({
      id: 'reaction-1',
      user: 'user-1',
      type: REACTION_TYPE.LIKE,
    })

    expect(reaction.id).toBe('reaction-1')
    expect(reaction.snapshot()).toEqual({
      id: 'reaction-1',
      user: 'user-1',
      type: REACTION_TYPE.LIKE,
    })
  })

  it('is taken back by the same type', () => {
    const reaction = Reaction.restore({
      id: 'reaction-1',
      user: 'user-1',
      type: REACTION_TYPE.LIKE,
    })

    expect(reaction.isTakenBackBy(REACTION_TYPE.LIKE)).toBe(true)
  })

  it('is replaced, not taken back, by another type', () => {
    const reaction = Reaction.restore({
      id: 'reaction-1',
      user: 'user-1',
      type: REACTION_TYPE.LIKE,
    })

    expect(reaction.isTakenBackBy(REACTION_TYPE.UNLIKE)).toBe(false)
  })

  it('snapshot is a copy', () => {
    const reaction = Reaction.create({
      id: 'reaction-1',
      user: 'user-1',
      type: REACTION_TYPE.UNLIKE,
    })
    const state = { ...reaction.snapshot(), type: REACTION_TYPE.LIKE }

    expect(state.type).toBe(REACTION_TYPE.LIKE)
    expect(reaction.snapshot().type).toBe(REACTION_TYPE.UNLIKE)
  })
})
