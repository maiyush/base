import { DATA_DRIVER, type DataDriver } from '@lowcodejs/shared'
import { afterEach, describe, expect, it } from 'vitest'

import { DataDriverChoice } from './data-driver-choice'

describe('DataDriverChoice', () => {
  afterEach(() => {
    DataDriverChoice.forget()
  })

  it('answers Mongo while nothing is stored, and remembers nothing', async () => {
    const stored: Array<DataDriver | null> = [null, DATA_DRIVER.POSTGRES]

    expect(
      await DataDriverChoice.resolve(async () => stored.shift() ?? null),
    ).toBe(DATA_DRIVER.MONGO)
    expect(
      await DataDriverChoice.resolve(async () => stored.shift() ?? null),
    ).toBe(DATA_DRIVER.POSTGRES)
  })

  it('remembers the stored driver for the life of the process', async () => {
    await DataDriverChoice.resolve(async () => DATA_DRIVER.POSTGRES)

    expect(await DataDriverChoice.resolve(async () => DATA_DRIVER.MONGO)).toBe(
      DATA_DRIVER.POSTGRES,
    )
  })

  it('reads again after forget', async () => {
    await DataDriverChoice.resolve(async () => DATA_DRIVER.POSTGRES)
    DataDriverChoice.forget()

    expect(await DataDriverChoice.resolve(async () => DATA_DRIVER.MONGO)).toBe(
      DATA_DRIVER.MONGO,
    )
  })
})
