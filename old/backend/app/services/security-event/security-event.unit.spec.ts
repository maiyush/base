import { describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import type { SecurityEventContract } from '#services/security-event/security-event.contract'
import SecurityEventService from '#services/security-event/security-event.service'
import { fromContainer } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

const service = fromContainer<SecurityEventContract>(SecurityEventService)

describe('SecurityEventService', () => {
  it('writes one stable warn line with request id, actor and route', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)

    await inRequest(
      { method: 'POST', routeUrl: '/authentication/sign-in' },
      async (request) => {
        service().record(request, 'rate-limit', { rule: 'sign-in-ip' })
      },
    )

    expect(warn).toHaveBeenCalledTimes(1)
    const [fields, message] = warn.mock.calls[0] ?? []
    expect(message).toBe('[security > rate-limit]')
    expect(fields).toMatchObject({
      event: 'rate-limit',
      rule: 'sign-in-ip',
      actorId: null,
      method: 'POST',
      route: '/authentication/sign-in',
    })
    expect(fields).toHaveProperty('requestId')
    warn.mockRestore()
  })
})
