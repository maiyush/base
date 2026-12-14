import { describe, expect, it } from 'vitest'

import { trashColumnPinning } from './use-trash-targets'

describe('trashColumnPinning', () => {
  it('pins selection and actions for whoever can send to the trash', () => {
    expect(trashColumnPinning(true)).toEqual({
      start: ['_select'],
      end: ['_actions'],
    })
  })

  it('without trash there is no selection or actions column to pin', () => {
    expect(trashColumnPinning(false)).toEqual({ start: [], end: [] })
  })
})
