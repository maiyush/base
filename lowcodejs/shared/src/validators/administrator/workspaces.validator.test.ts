import { describe, expect, it } from 'vitest'

import {
  AdministratorWorkspaceCreateValidator,
  AdministratorWorkspaceImportValidator,
  AdministratorWorkspaceUpdateValidator,
} from './workspaces.validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('workspaces validators', () => {
  it('create tells an empty workspace from a clone of the installation', () => {
    expect(
      AdministratorWorkspaceCreateValidator.parse({
        name: 'Acme',
        slug: 'acme',
      }),
    ).toEqual({ name: 'Acme', slug: 'acme' })
    expect(
      AdministratorWorkspaceCreateValidator.parse({
        name: 'Acme',
        slug: 'acme',
        cloneFrom: null,
      }),
    ).toEqual({ name: 'Acme', slug: 'acme', cloneFrom: null })
  })

  it('create refuses a slug that cannot name a database', () => {
    expect(() =>
      AdministratorWorkspaceCreateValidator.parse({
        name: 'A',
        slug: 'Acme_1',
      }),
    ).toThrow()
  })

  it('import keeps the package as it came', () => {
    const pkg = { version: 2, tables: [] }

    expect(
      AdministratorWorkspaceImportValidator.parse({
        name: 'Acme',
        slug: 'acme',
        package: pkg,
      }),
    ).toEqual({ name: 'Acme', slug: 'acme', package: pkg })
  })

  it('update never reads the slug', () => {
    expect(
      AdministratorWorkspaceUpdateValidator.parse({
        params: { _id: OID },
        body: { name: 'Acme', slug: 'outro' },
      }),
    ).toEqual({ params: { _id: OID }, body: { name: 'Acme' } })
  })

  it('update refuses a null or empty name, and still clears the description', () => {
    for (const name of [null, '', '   ']) {
      expect(() =>
        AdministratorWorkspaceUpdateValidator.parse({
          params: { _id: OID },
          body: { name },
        }),
      ).toThrow()
    }
    expect(
      AdministratorWorkspaceUpdateValidator.parse({
        params: { _id: OID },
        body: { description: null },
      }),
    ).toEqual({ params: { _id: OID }, body: { description: null } })
  })
})
