import { describe, expect, it } from 'vitest'

import {
  ALIAS_OF_FOLDER,
  ALIAS_PATHS,
  TypeResolver,
} from '#scripts/openapi/type-resolver'

/**
 * The alias table comes from `package.json#imports`; a wrong entry sends the
 * resolver to a file that does not exist and the type turns into an open
 * schema in the contract.
 */
describe('TypeResolver', () => {
  it('reads each alias as a prefix pair from package.json', () => {
    expect(ALIAS_PATHS).toContainEqual(['#exceptions/', 'app/exceptions/'])
  })

  it('derives the folder to alias table from the same pairs', () => {
    expect(ALIAS_OF_FOLDER).toContainEqual(['app/exceptions/', '#exceptions/'])
    expect(ALIAS_OF_FOLDER).toHaveLength(ALIAS_PATHS.length)
  })

  it('orders longer folders first so the most specific alias wins', () => {
    const lengths = ALIAS_PATHS.map(([, folder]) => folder.length)

    expect(lengths).toEqual([...lengths].sort((a, b) => b - a))
  })

  it('resolves an alias specifier to the source file', () => {
    expect(
      TypeResolver.targetOf('#exceptions/handler', '/repo/app/x.ts', '/repo'),
    ).toBe('/repo/app/exceptions/handler.ts')
  })

  it('resolves a relative specifier from the importing file', () => {
    expect(
      TypeResolver.targetOf('./types', '/repo/app/core/x.ts', '/repo'),
    ).toBe('/repo/app/core/types.ts')
  })

  it('has no target for a package specifier', () => {
    expect(TypeResolver.targetOf('mongodb', '/repo/app/x.ts', '/repo')).toBe(
      null,
    )
  })
})
