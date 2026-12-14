import type { Either } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { ObjectId, type Document, type WithId } from 'mongodb'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import type { RowCollection } from '#repositories/shared/row-collection'
import { RowLinks } from '#repositories/shared/row-links'
import { RowStore } from '#repositories/shared/row-store'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { provide } from '#tests/di-fixtures'

import RowMongoRepository from './row.mongo.repository'

/**
 * The `afterSave` script runs **after** the unit of work commit. On
 * Postgres the row creation and the links go in a transaction; with the hook
 * inside it, a ROLLBACK due to cardinality undid the row but not the
 * e-mail and the notification the script had already sent.
 */
const events: string[] = []

class RecordingUnitOfWork extends UnitOfWork {
  async run<L, R>(work: () => Promise<Either<L, R>>): Promise<Either<L, R>> {
    events.push('begin')
    try {
      const result = await work()
      events.push('commit')
      return result
    } catch (error) {
      events.push('rollback')
      throw error
    }
  }
}

class RecordingRowStore extends RowStore {
  constructor() {
    super({ id: 't', slug: 't', fields: {} })
  }

  collection(): RowCollection {
    throw new Error('a escrita deste spec nao passa pela collection')
  }

  override async insert(
    data: Document,
    options: { afterSave?: boolean } = {},
  ): Promise<WithId<Document>> {
    events.push(`insert(afterSave=${String(options.afterSave)})`)
    return { _id: new ObjectId(), ...data }
  }

  override async afterSave(): Promise<void> {
    events.push('afterSave')
  }
}

const TABLE = TableFactory.makeTable({
  _id: new ObjectId().toHexString(),
  slug: 't',
  fields: [],
})

function makeRows(fail: boolean): RowMongoRepository {
  const rows = configureServiceTest({
    service: RowMongoRepository,
    mocks: [
      provide(SettingRepository, {}),
      provide(UnitOfWork, new RecordingUnitOfWork()),
      provide(FieldRepository, {}),
      provide(TableRepository, {}),
      provide(RelationshipDefinitionRepository, {}),
      provide(RelationshipLinkRepository, {}),
    ],
  })
  vi.spyOn(rows, 'store').mockResolvedValue(new RecordingRowStore())
  vi.spyOn(RowLinks.prototype, 'persist').mockImplementation(async () => {
    events.push('persist')
    if (fail) throw new Error('cardinalidade')
  })
  return rows
}

describe('RowMongoRepository.create > afterSave outside the transaction', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    events.length = 0
  })

  it('runs after the commit, never inside the unit of work', async () => {
    const row = await makeRows(false).create(
      TABLE,
      { nome: 'x' },
      { hooks: {}, beforeSave: true },
    )

    expect(row._id).toBeTruthy()
    expect(events).toEqual([
      'begin',
      'insert(afterSave=false)',
      'persist',
      'commit',
      'afterSave',
    ])
  })

  it('with ROLLBACK the script does not run', async () => {
    await expect(
      makeRows(true).create(
        TABLE,
        { nome: 'x' },
        { hooks: {}, beforeSave: true },
      ),
    ).rejects.toThrow('cardinalidade')

    expect(events).toEqual([
      'begin',
      'insert(afterSave=false)',
      'persist',
      'rollback',
    ])
  })
})
