import { describe, expect, it } from 'vitest'

import { Emit } from '#scripts/openapi/emit'

/**
 * The security block and the 403 detail come from the middleware chain the
 * generator reads; a wrong reading publishes a protected route as public.
 */
describe('Emit.protectionDetail', () => {
  it('names the capability of a PermissionMiddleware', () => {
    expect(
      Emit.protectionDetail({
        name: 'PermissionMiddleware',
        args: ['MANAGE_USERS'],
      }),
    ).toBe('Exige a capacidade `MANAGE_USERS`.')
  })

  it('lists the roles of a RoleMiddleware', () => {
    expect(
      Emit.protectionDetail({
        name: 'RoleMiddleware',
        args: [['MASTER', 'ADMINISTRATOR']],
      }),
    ).toBe('Exige um destes papéis: MASTER, ADMINISTRATOR.')
  })

  it('names the table permission of a TableAccessMiddleware', () => {
    expect(
      Emit.protectionDetail({
        name: 'TableAccessMiddleware',
        args: [{ requiredPermission: 'VIEW_ROW' }],
      }),
    ).toBe('Exige a permissão `VIEW_ROW` na tabela.')
  })

  it('says nothing when the argument cannot be read', () => {
    expect(
      Emit.protectionDetail({ name: 'PermissionMiddleware', args: [] }),
    ).toBeNull()
    expect(
      Emit.protectionDetail({ name: 'TableAccessMiddleware', args: [null] }),
    ).toBeNull()
    expect(
      Emit.protectionDetail({ name: 'AuthenticationMiddleware', args: [] }),
    ).toBeNull()
  })
})

describe('Emit.securityOf', () => {
  it('has no security block for a route that never reads the session', () => {
    expect(
      Emit.securityOf([{ name: 'PermissionMiddleware', args: ['X'] }]),
    ).toBeNull()
  })

  it('requires the cookie for a required authentication', () => {
    expect(
      Emit.securityOf([
        { name: 'AuthenticationMiddleware', args: [{ optional: false }] },
      ]),
    ).toBe('[{ cookieAuth: [] }]')
  })

  it('also answers anonymous for an optional authentication', () => {
    expect(
      Emit.securityOf([
        { name: 'AuthenticationMiddleware', args: [{ optional: true }] },
      ]),
    ).toBe('[{ cookieAuth: [] }, {}]')
  })
})

describe('Emit.dropsUnauthorized', () => {
  it('is true only for an optional authentication', () => {
    expect(
      Emit.dropsUnauthorized({
        name: 'AuthenticationMiddleware',
        args: [{ optional: true }],
      }),
    ).toBe(true)
    expect(
      Emit.dropsUnauthorized({ name: 'AuthenticationMiddleware', args: [] }),
    ).toBe(false)
    expect(
      Emit.dropsUnauthorized({
        name: 'PermissionMiddleware',
        args: [{ optional: true }],
      }),
    ).toBe(false)
  })
})

describe('Emit.isMultipart', () => {
  it('is true when a property is binary', () => {
    expect(
      Emit.isMultipart({
        type: 'object',
        properties: {
          name: { type: 'string' },
          file: { type: 'string', format: 'binary' },
        },
      }),
    ).toBe(true)
  })

  it('is false for a JSON body or a schema without properties', () => {
    expect(
      Emit.isMultipart({
        type: 'object',
        properties: { name: { type: 'string' } },
      }),
    ).toBe(false)
    expect(Emit.isMultipart({ type: 'string' })).toBe(false)
  })
})
