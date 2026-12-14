import { ObjectId, type Document, type WithId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import type { AnyModelDefinition } from '#core/define-model'
import { RefLoader } from '#repositories/shared/ref-loader'
import type { RefSource } from '#repositories/shared/ref-loader'
import type { RowFindResult } from '#repositories/shared/row-collection'

/**
 * The row ref tree excludes the password subfield of a related table's
 * groups with a dotted key (`acessos.senha: 0`). The Postgres driver projects
 * whole columns and groups, so the dotted key leaves the subdocuments after
 * the read, the same on both drivers.
 */

const DEFINITION: AnyModelDefinition = {
  name: 'clientes',
  collection: 'clientes',
  scoped: false,
  softDelete: false,
  fields: {},
  indexes: [],
}

const RELATED_ID = new ObjectId()

/** Records the projection it got and returns one stored row. */
class RecordingSource implements RefSource {
  readonly definition = DEFINITION
  readonly projections: Array<Document | undefined> = []

  find(_filter?: Document, options?: { projection?: Document }): RowFindResult {
    this.projections.push(options?.projection)
    const row: WithId<Document> = {
      _id: RELATED_ID,
      nome: 'Ana',
      senha: '$2b$12$hash',
      acessos: [
        { login: 'ana', senha: '$2b$12$hash-1' },
        { login: 'bia', senha: '$2b$12$hash-2' },
      ],
    }
    return { toArray: async (): Promise<WithId<Document>[]> => [row] }
  }
}

describe('loadRefs > exclusion projection', () => {
  it('drops a group subfield after the read and sends only top-level keys', async () => {
    const source = new RecordingSource()
    const docs: Document[] = [{ cliente: RELATED_ID }]

    await RefLoader.loadRefs(docs, 'cliente', source, {
      senha: 0,
      'acessos.senha': 0,
    })

    expect(source.projections).toEqual([{ senha: 0 }])
    expect(docs[0]?.cliente.acessos).toEqual([
      { login: 'ana' },
      { login: 'bia' },
    ])
  })
})
