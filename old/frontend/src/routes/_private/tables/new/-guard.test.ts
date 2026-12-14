import { describe, expect, it } from 'vitest'

import { Route as blank } from './blank'
import { Route as choice } from './index'
import { Route as clone } from '../clone/index'
import { Route as importFile } from '../import-file/index'
import { Route as schemaImport } from '../schema-import/index'

// F9-01: only `import-file` and `schema-import` had the CREATE_TABLE guard; the
// choice, the blank form and the clone opened for whoever the API rejects on
// submit.
describe('table creation routes', () => {
  it.each([
    ['/tables/new', choice],
    ['/tables/new/blank', blank],
    ['/tables/clone', clone],
    ['/tables/schema-import', schemaImport],
    ['/tables/import-file', importFile],
  ])('%s has beforeLoad', (_path, route) => {
    expect(route.options.beforeLoad).toBeTypeOf('function')
  })
})
