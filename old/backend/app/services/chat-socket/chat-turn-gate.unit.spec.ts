import { describe, expect, it } from 'vitest'

import ChatSocketService from '#services/chat-socket/chat-socket.service'
import { fromContainer } from '#tests/di-fixtures'

const subject = fromContainer<ChatSocketService>(ChatSocketService)

/**
 * `socket.on(MESSAGE, async ...)` serializes nothing: the previous handler stays
 * in the provider `await` while the next packet has already arrived. Without the gate,
 * N messages in a row became N parallel conversations over the same socket,
 * mutating the same message array.
 */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('chat: one turn per connection', () => {
  it('refuses the second message while the first has not finished', async () => {
    const gate = subject().createTurnGate()
    const first = deferred()
    let runs = 0

    const firstOne = gate.run(async () => {
      runs += 1
      await first.promise
    })

    const secondOne = await gate.run(async () => {
      runs += 1
    })

    expect(secondOne).toBe(false)
    expect(runs).toBe(1)

    first.resolve()
    expect(await firstOne).toBe(true)
  })

  it('the gate reopens after the turn', async () => {
    const gate = subject().createTurnGate()

    expect(await gate.run(async () => {})).toBe(true)
    expect(await gate.run(async () => {})).toBe(true)
  })

  it('the gate reopens even when the turn throws', async () => {
    const gate = subject().createTurnGate()

    await expect(
      gate.run(async () => {
        throw new Error('provedor fora do ar')
      }),
    ).rejects.toThrow('provedor fora do ar')

    // Without the `finally`, an error in the middle of an answer left the connection mute
    // forever.
    expect(await gate.run(async () => {})).toBe(true)
  })
})
