import { describe, expect, it } from 'vitest'

import {
  AdministratorUserGroupCreateValidator,
  AdministratorUserGroupUpdateValidator,
} from './user-groups.validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('user-groups validators', () => {
  it('create turns the blank description into null', () => {
    expect(
      AdministratorUserGroupCreateValidator.parse({
        name: 'G',
        description: '',
        permissions: [OID],
      }),
    ).toEqual({ name: 'G', description: null, permissions: [OID] })
  })

  // The screen accepted 2048 and the API refused: the ceiling is a single one, the API's.
  it('create refuses a description over 255 characters', () => {
    expect(() =>
      AdministratorUserGroupCreateValidator.parse({
        name: 'G',
        description: 'a'.repeat(256),
        permissions: [OID],
      }),
    ).toThrow()
  })

  it('create requires at least one permission', () => {
    expect(() =>
      AdministratorUserGroupCreateValidator.parse({
        name: 'G',
        description: null,
        permissions: [],
      }),
    ).toThrow()
  })

  it('update accepts a partial body', () => {
    expect(
      AdministratorUserGroupUpdateValidator.parse({
        params: { _id: OID },
        body: { name: 'H' },
      }),
    ).toEqual({ params: { _id: OID }, body: { name: 'H' } })
  })
})
