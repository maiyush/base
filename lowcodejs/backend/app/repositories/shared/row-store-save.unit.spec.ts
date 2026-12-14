import { ObjectId, type Document, type WithId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { RowHooks } from '#repositories/row/row.repository'
import type { RowCollection } from '#repositories/shared/row-collection'
import { RowStore } from '#repositories/shared/row-store'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import { type RecordedCall, recordingDb } from '#tests/unit-fixtures'

/**
 * The `save()` of a read row stores **only what changed**, as the Mongoose
 * `save()` stored the modified paths. Rewriting the whole document was a
 * lost update: whoever saved a group item sent back to the database the old `titulo`
 * over another user's concurrent edit.
 */
class FakeRowStore extends RowStore {
  readonly calls: RecordedCall[] = []

  constructor() {
    super({
      id: 'tbl',
      slug: 'pedidos',
      fields: RowStore.rowFieldSpecs({
        titulo: { type: 'String', required: false },
        itens: [
          {
            type: 'Embedded',
            required: false,
            schema: { nome: { type: 'String', required: false } },
          },
        ],
      }),
    })
  }

  collection(): RowCollection {
    // Only the preparation (strict/cast/validation) is real; the write is recorded.
    return new ScopedCollection<Document>(
      recordingDb(this.calls, () => Promise.resolve({})),
      this.definition,
    )
  }
}

function read(): WithId<Document> {
  return {
    _id: new ObjectId(),
    titulo: 'antigo',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    itens: [{ _id: new ObjectId(), nome: 'a' }],
  }
}

describe('RowStore.save', () => {
  it('stores only the requested path, never the rest of the read row', async () => {
    const store = new FakeRowStore()
    const doc = read()
    doc.itens = [...doc.itens, { nome: 'b' }]
    await TenantScope.runInInstallationScope(() =>
      store.save(doc, { hooks: null, paths: ['itens'] }),
    )

    const update = store.calls.find((call) => call.method === 'updateOne')
    expect(update).toBeDefined()
    const set = update?.args[1]?.$set
    expect(Object.keys(set).sort()).toEqual(['itens', 'updatedAt'])
    expect(set.itens).toHaveLength(2)
  })

  it('what beforeSave touched also goes', async () => {
    const store = new FakeRowStore()
    const hooks: RowHooks = {
      beforeSave: async ({ doc }: { doc: Document }): Promise<void> => {
        doc.titulo = 'pelo script'
      },
    }
    await TenantScope.runInInstallationScope(() =>
      store.save(read(), { hooks, paths: ['itens'] }),
    )
    const set = store.calls.find((call) => call.method === 'updateOne')?.args[1]
      ?.$set
    expect(set.titulo).toBe('pelo script')
  })

  it('returns the document with createdAt and the untouched fields', async () => {
    const store = new FakeRowStore()
    const doc = read()
    const saved = await TenantScope.runInInstallationScope(() =>
      store.save(doc, { hooks: null, paths: ['itens'] }),
    )
    expect(saved.createdAt).toEqual(doc.createdAt)
    expect(saved.titulo).toBe('antigo')
    expect(saved._id).toEqual(doc._id)
  })
})
