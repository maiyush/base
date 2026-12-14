import { DATA_DRIVER } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import RowMongoRepository from '#repositories/row/row.mongo.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { provide } from '#tests/di-fixtures'

const UNSAFE = 'Table slug is not a safe collection name'

/**
 * The table slug is the collection (Mongo) or table (Postgres) name. The
 * guard that refuses `.` and `$` ran in the table provisioning only (`Table.provisionRefusal`), and
 * every other caller reached the driver with whatever slug the document had
 * (F4b-10): opening the store is the one door all of them share.
 */
describe('row repository > table slug', () => {
  function setup(): RowMongoRepository {
    return configureServiceTest({
      service: RowMongoRepository,
      mocks: [
        provide(SettingRepository, {
          storedDataDriver: async (): Promise<string> => DATA_DRIVER.MONGO,
        }),
        provide(FieldRepository, {}),
        provide(UnitOfWork, {}),
        provide(TableRepository, {}),
        provide(RelationshipDefinitionRepository, {}),
        provide(RelationshipLinkRepository, {}),
      ],
    })
  }

  it.each(['clientes.admin', '$cmd', 'a.$b'])(
    'refuses %s before the driver opens anything',
    async (slug) => {
      await expect(
        setup().sync(
          TableFactory.makeTable({ _id: `slug-${slug}`, slug, _schema: {} }),
        ),
      ).rejects.toThrow(UNSAFE)
    },
  )

  // `constructor` is a field path hazard, not a collection name one: a table
  // with that slug may be installed and must keep opening. Without a database
  // the open itself fails, past the guard.
  it.each(['clientes', 'constructor'])('lets %s through', async (slug) => {
    const opening = setup().sync(
      TableFactory.makeTable({ _id: `open-${slug}`, slug, _schema: {} }),
    )

    await expect(opening).rejects.toThrow()
    await expect(opening).rejects.not.toThrow(UNSAFE)
  })
})
