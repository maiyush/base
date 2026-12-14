import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'

import { eligibleUserIds } from './_shared.user-batch'

describe('eligibleUserIds', () => {
  it('keeps the ids the guard accepts, in the order read', async () => {
    const users = [
      UserFactory.makeUser({ _id: 'a' }),
      UserFactory.makeUser({ _id: 'b' }),
      UserFactory.makeUser({ _id: 'c' }),
    ]

    const ids = await eligibleUserIds(users, async (user) => user._id !== 'b')

    expect(ids).toEqual(['a', 'c'])
  })

  it('asks the guard one account at a time', async () => {
    const asked: string[] = []
    let running = 0
    let overlap = false

    await eligibleUserIds(
      [UserFactory.makeUser({ _id: 'a' }), UserFactory.makeUser({ _id: 'b' })],
      async (user) => {
        running += 1
        if (running > 1) overlap = true
        asked.push(user._id)
        await Promise.resolve()
        running -= 1
        return true
      },
    )

    expect(asked).toEqual(['a', 'b'])
    expect(overlap).toBe(false)
  })
})
