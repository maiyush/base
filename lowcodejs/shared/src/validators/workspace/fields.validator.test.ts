import { describe, expect, it } from 'vitest'

import {
  WorkspaceFieldCreateValidator,
  WorkspaceFieldUpdateValidator,
} from './fields.validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('fields validators', () => {
  it('create fills the configuration defaults of the model', () => {
    const { body } = WorkspaceFieldCreateValidator.parse({
      params: { slug: 'clientes' },
      body: { name: 'Nome', type: 'TEXT_SHORT' },
    })

    expect(body.required).toBe(false)
    expect(body.widthInForm).toBe(50)
    expect(body.dropdown).toEqual([])
    expect(body.locked).toBeUndefined()
  })

  it('create refuses a native type', () => {
    expect(() =>
      WorkspaceFieldCreateValidator.parse({
        params: { slug: 'clientes' },
        body: { name: 'Criador', type: 'CREATOR' },
      }),
    ).toThrow()
  })

  it('create refuses a category tree without labels', () => {
    expect(() =>
      WorkspaceFieldCreateValidator.parse({
        params: { slug: 'clientes' },
        body: { name: 'Setor', type: 'CATEGORY', category: [{ id: 'a' }] },
      }),
    ).toThrow()
  })

  it('update accepts the native type and drops a trash date sent by the client', () => {
    const { params, body } = WorkspaceFieldUpdateValidator.parse({
      params: { slug: 'clientes', _id: OID },
      body: {
        name: 'Criador',
        type: 'CREATOR',
        trashed: true,
        trashedAt: '2026-10-22T10:00:00.000Z',
      },
    })

    expect(params._id).toBe(OID)
    expect(body).not.toHaveProperty('trashedAt')
  })
})
