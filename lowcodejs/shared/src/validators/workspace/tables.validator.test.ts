import { describe, expect, it } from 'vitest'

import {
  WorkspaceTableCreateValidator,
  WorkspaceTableUpdateValidator,
} from './tables.validator.js'

describe('tables validators', () => {
  it('create refuses a name out of the allowed characters', () => {
    expect(() =>
      WorkspaceTableCreateValidator.parse({ name: 'Clientes!' }),
    ).toThrow()
    expect(
      WorkspaceTableCreateValidator.parse({ name: 'Clientes 2026' }),
    ).toEqual({ name: 'Clientes 2026', style: 'LIST' })
  })

  it('update does not fill omitted keys with defaults', () => {
    const payload = WorkspaceTableUpdateValidator.parse({
      params: { slug: 'clientes' },
      body: {
        name: 'Clientes',
        description: null,
        logo: null,
        methods: {
          beforeSave: { code: null },
          afterSave: { code: null },
          onLoad: { code: null },
        },
      },
    })

    expect(payload.body.style).toBeUndefined()
    expect(payload.body.fieldOrderList).toBeUndefined()
    expect(payload.params.slug).toBe('clientes')
  })

  it('update refuses an unknown sort direction', () => {
    expect(() =>
      WorkspaceTableUpdateValidator.parse({
        params: { slug: 'clientes' },
        body: {
          name: 'Clientes',
          description: null,
          logo: null,
          methods: {
            beforeSave: { code: null },
            afterSave: { code: null },
            onLoad: { code: null },
          },
          order: { field: 'nome', direction: 'up' },
        },
      }),
    ).toThrow()
  })
})
