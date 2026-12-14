import { describe, expect, it } from 'vitest'

import type { z } from '#core/validator'
import { EnvReader } from '#start/env'

/**
 * The hop count was the accepted format and is the target of GHSA-3m5p-2c4r-xxw2:
 * counting hops, whoever reaches the port directly prefixes `X-Forwarded-For` with as
 * much as they want and picks which entry Fastify will read. fastify 5.12.3
 * removed `number` from the `trustProxy` type when fixing it.
 *
 * What this file protects is the silent path: if the count became the
 * list `['1']`, no proxy would match, every `request.ip` would become the
 * proxy's IP, and the limiter would count the whole world as a single client — without
 * any error showing up.
 */
describe('trustProxy', () => {
  const read = (
    value: string | undefined,
  ): z.ZodSafeParseResult<string | false> => {
    return EnvReader.trustProxy().safeParse(value)
  }

  it('missing is no trusted proxy', () => {
    expect(read(undefined)).toMatchObject({ success: true, data: false })
  })

  it('`0` says the same as missing, and is not a count', () => {
    expect(read('0')).toMatchObject({ success: true, data: false })
  })

  it('returns the IP/CIDR list intact', () => {
    expect(read('10.0.0.0/8,172.16.0.0/12')).toMatchObject({
      success: true,
      data: '10.0.0.0/8,172.16.0.0/12',
    })
  })

  it('refuses the hop count instead of treating it as an address', () => {
    const result = read('1')

    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain(
      'GHSA-3m5p-2c4r-xxw2',
    )
  })
})
