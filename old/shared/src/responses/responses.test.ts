import { describe, expect, it } from 'vitest'

import { AdministratorMenuShowResponse } from './administrator/menus.response.js'
import { ErrorEnvelope, Envelope } from './envelope.js'
import { WorkspaceRowShowResponse } from './workspace/rows.response.js'

const document = {
  _id: 'a1',
  createdAt: '2026-10-30T00:00:00.000Z',
  updatedAt: null,
  trashedAt: null,
  trashed: false,
}

const group = {
  ...document,
  name: 'Admin',
  slug: 'admin',
  description: null,
  permissions: [],
  encompasses: [],
}

const user = {
  ...document,
  name: 'Ana',
  email: 'ana@example.com',
  status: 'ACTIVE',
  group,
  groups: [],
  notificationsEnabled: true,
}

describe('response contract', () => {
  it('reads the error envelope and drops what it does not declare', () => {
    const body = ErrorEnvelope.parse({
      message: 'Campo obrigatório',
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { name: 'Campo obrigatório' },
      stack: 'leak',
    })

    expect(body).toEqual({
      message: 'Campo obrigatório',
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { name: 'Campo obrigatório' },
    })
  })

  it('reads a row whose dynamic field holds related rows', () => {
    const related = {
      _id: 'r2',
      creator: user,
      createdAt: document.createdAt,
      updatedAt: null,
      trashedAt: null,
      title: 'Related',
    }
    const row = WorkspaceRowShowResponse.parse({
      ...related,
      _id: 'r1',
      title: 'Main',
      tags: ['a', 'b'],
      relation: [related],
    })

    expect(row.relation).toEqual([related])
    expect(row.tags).toEqual(['a', 'b'])
  })

  it('refuses a row value outside the field vocabulary', () => {
    const result = WorkspaceRowShowResponse.safeParse({
      _id: 'r1',
      creator: user,
      createdAt: document.createdAt,
      updatedAt: null,
      trashedAt: null,
      broken: 42,
    })

    expect(result.success).toBe(false)
  })

  it('reads a menu whose parent is a menu or an id', () => {
    const menu = {
      ...document,
      name: 'Root',
      slug: 'root',
      type: 'SEPARATOR',
      table: null,
      parent: null,
      url: null,
      html: null,
      icon: null,
      owner: null,
      order: 0,
      isInitial: false,
      extension: null,
    }

    const child = AdministratorMenuShowResponse.parse({
      ...menu,
      slug: 'child',
      parent: menu,
      children: [{ ...menu, parent: 'a1' }],
    })

    expect(child.parent).toEqual(menu)
    expect(child.children?.[0]?.parent).toBe('a1')
  })

  it('wraps a record schema in the paginated envelope', () => {
    const page = Envelope.paginated(ErrorEnvelope).parse({
      data: [],
      meta: { total: 0, page: 1, perPage: 20, lastPage: 1, firstPage: 0 },
    })

    expect(page.meta.lastPage).toBe(1)
  })
})
