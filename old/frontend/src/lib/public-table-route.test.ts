import { describe, expect, it } from 'vitest'

import { isPublicTableViewPath } from './public-table-route'

describe('isPublicTableViewPath', () => {
  it('accepts list, record and link with workspace', () => {
    expect(isPublicTableViewPath('/tables/clientes')).toBe(true)
    expect(isPublicTableViewPath('/tables/clientes/row')).toBe(true)
    expect(isPublicTableViewPath('/tables/clientes/joao')).toBe(true)
    expect(isPublicTableViewPath('/w/acme/tables/clientes')).toBe(true)
  })

  // F10-06 (audit 2) dismissed: the public form is a feature.
  // A table with public `CREATE_ROW` accepts a record without a session
  // (`POST /tables/:slug/rows` with optional authentication and an anonymous quota), and the
  // Form menu item type points to `row/create`. The backend decides,
  // through the bindings.
  it('accepts the public record create form', () => {
    expect(isPublicTableViewPath('/tables/clientes/row/new')).toBe(true)
    expect(isPublicTableViewPath('/tables/clientes/row/create')).toBe(true)
  })

  it('rejects the create screens and the reserved sub-routes', () => {
    for (const path of [
      '/tables/new',
      '/tables/create',
      '/tables/clone',
      '/tables/import-file',
      '/tables/schema-import',
      '/tables/clientes/detail',
      '/tables/clientes/edit',
      '/tables',
    ]) {
      expect(isPublicTableViewPath(path)).toBe(false)
    }
  })
})
