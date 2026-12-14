import { describe, expect, it } from 'vitest'

import { runPool, sliceOf } from './chunking'

const PART_SIZE = 8 * 1024 * 1024

function fileOf(size: number): File {
  return new File([new Uint8Array(size)], 'arquivo.bin')
}

describe('sliceOf', () => {
  it('cuts each part at its offset', () => {
    const file = fileOf(PART_SIZE * 3)

    expect(sliceOf(file, 1, PART_SIZE).size).toBe(PART_SIZE)
    expect(sliceOf(file, 2, PART_SIZE).size).toBe(PART_SIZE)
    expect(sliceOf(file, 3, PART_SIZE).size).toBe(PART_SIZE)
  })

  it('leaves the last part with the remainder, not the full size', () => {
    const file = fileOf(PART_SIZE * 2 + 1234)

    expect(sliceOf(file, 3, PART_SIZE).size).toBe(1234)
  })

  it('covers the whole file without overlapping or leaving a gap', () => {
    const size = PART_SIZE * 4 + 77
    const file = fileOf(size)
    const partCount = Math.ceil(size / PART_SIZE)

    let total = 0
    for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
      total += sliceOf(file, partNumber, PART_SIZE).size
    }

    expect(partCount).toBe(5)
    expect(total).toBe(size)
  })

  it('does not open a second part for a file smaller than a chunk', () => {
    const file = fileOf(10)

    expect(sliceOf(file, 1, PART_SIZE).size).toBe(10)
  })
})

describe('runPool', () => {
  it('the first failure stops the other lanes and aborts the in-flight ones', async () => {
    const started: Array<number> = []
    const aborted: Array<number> = []

    await expect(
      runPool([1, 2, 3, 4, 5, 6], 2, async (item, signal) => {
        started.push(item)
        if (item === 1) throw new Error('parte 1 falhou')
        await new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted.push(item)
            resolve()
          })
        })
      }),
    ).rejects.toThrow('parte 1 falhou')

    // Only the first two went out; nobody took 3 after the failure, and 2,
    // which was in flight, got the abort.
    expect(started).toEqual([1, 2])
    expect(aborted).toEqual([2])
  })
})
