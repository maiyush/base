import { describe, expect, it } from 'vitest'

import { toggleReaction, withActiveChannel } from './forum-helpers'
import { parseStoredIdLists } from './local-store'
import type { ReactionEntry } from './row-read'
import { makeRow } from './test-factories'

/**
 * The forum reaction reassigned `users` on the memoized messages object:
 * the screen changed before the server responded, and stayed that way on refusal.
 */

describe('toggleReaction', () => {
  it('does not change the received list', () => {
    const original: Array<ReactionEntry> = [{ emoji: '👍', users: ['u1'] }]
    const snapshot = structuredClone(original)

    toggleReaction(original, '👍', 'u2')
    toggleReaction(original, '👍', 'u1')

    expect(original).toEqual(snapshot)
  })

  it('turns on for whoever did not have it and off for whoever had it', () => {
    const entries: Array<ReactionEntry> = [{ emoji: '👍', users: ['u1'] }]

    const [ligado] = toggleReaction(entries, '👍', 'u2')
    const [desligado] = toggleReaction(entries, '👍', 'u1')
    if (!ligado || !desligado) throw new Error('reacao 👍 sumiu da lista')

    expect(ligado.users).toEqual(['u1', 'u2'])
    expect(desligado.users).toEqual([])
  })

  it('a new emoji goes at the end', () => {
    expect(toggleReaction([], '🎉', 'u1')).toEqual([
      { emoji: '🎉', users: ['u1'] },
    ])
  })
})

describe('parseStoredIdLists', () => {
  it('reads the map per channel and normalizes the ids', () => {
    expect(parseStoredIdLists('{"c1":["m1",2,""]}')).toEqual({
      c1: ['m1', '2'],
    })
  })

  it('missing, broken or out-of-shape text becomes empty', () => {
    expect(parseStoredIdLists(null)).toEqual({})
    expect(parseStoredIdLists('{quebrado')).toEqual({})
    expect(parseStoredIdLists('[1,2]')).toEqual({})
  })
})

/**
 * The channel list and the active channel poll on separate cycles. A list
 * fetched before a message was sent must not bring the channel back.
 */
describe('withActiveChannel', () => {
  const listRow = {
    ...makeRow({ titulo: 'Geral' }),
    _id: 'c1',
    updatedAt: '2026-10-15T10:00:00.000Z',
  }
  const other = { ...makeRow(), _id: 'c2' }

  it('keeps the list when there is no active channel data', () => {
    const rows = [listRow, other]
    expect(withActiveChannel(rows, undefined)).toBe(rows)
  })

  it('shows the polled channel over an older or equal list row', () => {
    const channel = {
      ...listRow,
      titulo: 'Geral (nova)',
      updatedAt: '2026-10-15T10:00:05.000Z',
    }
    expect(withActiveChannel([listRow, other], channel)).toEqual([
      channel,
      other,
    ])
    const same = { ...listRow, titulo: 'detalhe' }
    expect(withActiveChannel([listRow], same)).toEqual([same])
  })

  it('keeps the list row when it is strictly newer', () => {
    const stale = { ...listRow, updatedAt: '2026-10-15T09:59:00.000Z' }
    expect(withActiveChannel([listRow, other], stale)).toEqual([listRow, other])
  })
})
