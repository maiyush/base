import { describe, expect, it } from 'vitest'

import { createSaveRunner } from './save-runner'

/**
 * Auto-save discarded the request that arrived with another in flight: the edit made
 * during a save was left unsaved.
 */

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('createSaveRunner', () => {
  it('a request during an in-flight save runs after it, and is not lost', async () => {
    const firstFlight = deferred()
    const secondFlight = deferred()
    const voos = [firstFlight, secondFlight]
    let chamadas = 0
    const runner = createSaveRunner(async () => {
      const voo = voos[chamadas]
      if (!voo) throw new Error('save alem dos dois esperados')
      chamadas += 1
      await voo.promise
    })

    const first = runner.run()
    const second = runner.run()
    const third = runner.run()
    expect(chamadas).toBe(1)

    firstFlight.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(chamadas).toBe(2)

    secondFlight.resolve()
    await Promise.all([first, second, third])
    // Three requests, two saves: the two mid-flight ones collapse into one.
    expect(chamadas).toBe(2)
    expect(runner.isRunning()).toBe(false)
  })

  it('a failure frees the runner for the next request', async () => {
    let chamadas = 0
    const runner = createSaveRunner((): Promise<void> => {
      chamadas += 1
      if (chamadas === 1) return Promise.reject(new Error('falhou'))
      return Promise.resolve()
    })

    await expect(runner.run()).rejects.toThrow('falhou')
    await runner.run()
    expect(chamadas).toBe(2)
  })
})
