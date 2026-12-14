import { FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Field,
  FieldConfigurationRelationship,
  Table,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { USER_MODEL } from '#models/user'

import { FieldRefs } from './field-refs'
import type { RefSource } from './ref-loader'
import { RowRefTree } from './row-ref-tree'

/**
 * The RELATIONSHIP populate pushed `{ path, model }` without `select`,
 * so the target row came out whole inside the subdocument.
 *
 * `maskPasswords` is **flat** over `table.fields` of the route table, so the
 * PASSWORD field of the **target** table was never masked: the bcrypt hash travelled
 * in the listing. With the negative `select` it is not even read.
 */

const RELATION_CONFIG: FieldConfigurationRelationship = {
  table: { _id: 'tbl-alvo', slug: 'contas' },
  field: { _id: 'fld-1', slug: 'nome' },
  order: 'asc',
  relationshipId: 'rel-1',
  side: 'source',
  mirror: { multiple: true, visible: true },
}

const RELATION_FIELD = FieldFactory.makeRelationshipField(RELATION_CONFIG, {
  slug: 'conta',
  multiple: false,
})

/** The target table has two passwords and a common field. */
const TARGET_TABLE = TableFactory.makeTable({
  _id: 'tbl-alvo',
  fields: [
    FieldFactory.makeTextShortField({ slug: 'nome' }),
    FieldFactory.makePasswordField({ slug: 'senha' }),
    FieldFactory.makePasswordField({ slug: 'senha-antiga' }),
  ],
})

// The tree only keeps the source on the node; no query runs here.
const SOURCE: RefSource = {
  find: () => ({ toArray: async () => [] }),
  definition: USER_MODEL,
}

function makeTree(): RowRefTree {
  return new RowRefTree(
    {
      byId: async (): Promise<Table> => TARGET_TABLE,
      bySlug: async (): Promise<Table> => TARGET_TABLE,
    },
    async () => SOURCE,
  )
}

describe('populate > target table password is not read', () => {
  it('projects out the PASSWORD fields of the target table', async () => {
    const fields: Field[] = [RELATION_FIELD]

    const populate = await makeTree().build(fields, [], 1)

    const node = populate.find((item) => item.path === 'conta')

    expect(node?.projection).toEqual({ senha: 0, 'senha-antiga': 0 })
  })

  it('target without a password gets no projection (does not change the existing read)', async () => {
    TARGET_TABLE.fields = [FieldFactory.makeTextShortField({ slug: 'nome' })]

    const populate = await makeTree().build([RELATION_FIELD], [], 1)

    const node = populate.find((item) => item.path === 'conta')

    expect(node).toBeDefined()
    expect(node?.projection).toBeUndefined()
  })
})

/**
 * F4-15: FILE was the only ref in the map without a projection, and the row carried the
 * whole `Storage` document to whoever read it: upload owner, multipart `uploadId`,
 * `location`, migration state. The screen only uses what the client
 * `Storage` describes.
 */
describe('FieldRefs', () => {
  const INTERNAL = ['owner', 'uploadId', 'partSize', 'location']

  it.each(['top', 'group'] as const)(
    'FILE (%s) loads only what the file screen uses',
    (level) => {
      const source = FieldRefs.resolvers()[level](FIELD_TYPE.FILE)
      const projection = source?.projection ?? {}

      expect(projection).toMatchObject({
        filename: 1,
        originalName: 1,
        mimetype: 1,
        size: 1,
      })
      for (const key of INTERNAL) expect(projection).not.toHaveProperty(key)
    },
  )
})
