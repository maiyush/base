import { describe, expect, it } from 'vitest'

import McpArgumentsService from '#services/mcp-arguments/mcp-arguments.service'
import { fromContainer } from '#tests/di-fixtures'

describe('McpArgumentsService', () => {
  const service = fromContainer<McpArgumentsService>(McpArgumentsService)

  it('checks the value against the JSON Schema type', () => {
    expect(service().matches('a', 'string')).toBe(true)
    expect(service().matches(1.5, 'integer')).toBe(false)
    expect(service().matches(Number.NaN, 'number')).toBe(false)
    expect(service().matches([], 'object')).toBe(false)
    expect(service().matches([], 'array')).toBe(true)
  })

  it('reads each argument in the requested shape, or null', () => {
    const args = { title: 'x', limit: 3, done: false, fields: { a: 1 } }
    expect(service().text(args, 'title')).toBe('x')
    expect(service().text(args, 'limit')).toBeNull()
    expect(service().number(args, 'limit')).toBe(3)
    expect(service().boolean(args, 'done')).toBe(false)
    expect(service().object(args, 'fields')).toEqual({ a: 1 })
    expect(service().object({ fields: ['a'] }, 'fields')).toBeNull()
  })
})
