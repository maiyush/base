import { describe, expect, it } from 'vitest'

import { USER_STATUS } from './entity'
import {
  HTTP_METHOD_BADGE,
  USER_STATUS_BADGE,
  httpStatusBadge,
} from './status-badge'

describe('status badges', () => {
  it('paints a server error red and a client error amber', () => {
    expect(httpStatusBadge(500)).toBe('destructive')
    expect(httpStatusBadge(503)).toBe('destructive')
    expect(httpStatusBadge(404)).toBe('warning')
    expect(httpStatusBadge(422)).toBe('warning')
  })

  it('gives one color per user status and per HTTP method', () => {
    expect(USER_STATUS_BADGE[USER_STATUS.ACTIVE]).toBe('success')
    expect(USER_STATUS_BADGE[USER_STATUS.INACTIVE]).toBe('secondary')
    expect(HTTP_METHOD_BADGE.GET).toBe('success')
    expect(HTTP_METHOD_BADGE.DELETE).toBe('destructive')
    expect(HTTP_METHOD_BADGE.PUT).toBe(HTTP_METHOD_BADGE.PATCH)
  })
})
