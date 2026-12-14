import { RELATIONSHIP_ON_DELETE, TABLE_PROFILE } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import type { ServiceMock } from 'fastify-decorators/testing'

import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import type { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import type { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'

/** The instant every table unit spec runs at. */
export const TABLE_NOW = new Date('2026-10-16T12:00:00Z')

export const OWNER_ID = '0000000000000000000000aa'

/** The owner of the seeded tables, as a read loads it. */
export const OWNER = UserFactory.makeUser({
  _id: OWNER_ID,
  name: 'Dona',
  email: 'dona@lowcodejs.test',
})

/** A table in the memory repository, owned by `OWNER` unless overridden. */
export function seedTable(
  tables: TableMemoryRepository,
  overrides: Partial<Table> = {},
): Table {
  const table = TableFactory.makeTable({
    _id: tables.nextId(),
    owner: OWNER,
    members: [{ user: OWNER_ID, profile: TABLE_PROFILE.OWNER }],
    ...overrides,
  })
  tables.seed(table)
  return table
}

/**
 * A self relationship of `table`, live in the memory repository: what a purge
 * has to clean (`RelationshipDeletionService.cleanupTable`).
 */
export async function seedSelfRelationship(
  definitions: RelationshipDefinitionMemoryRepository,
  table: Table,
): Promise<void> {
  const end = {
    table: { _id: table._id, slug: table.slug },
    field: { _id: `${table._id}-pai`, slug: 'pai' },
    visible: true,
    label: table.name,
  }
  await definitions.create(
    RelationshipDefinition.create({
      id: definitions.nextId(),
      source: end,
      target: { ...end, field: { _id: `${table._id}-filhos`, slug: 'filhos' } },
      onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      createdAt: TABLE_NOW,
    }),
  )
}

/**
 * What a table use-case reads and writes, over the memory repositories: the table
 * and field repositories, a store that compiles nothing (`RowRepository.sync`), the
 * real `SlugService`, the Registered group lookup and who sees a field (`visibility`,
 * asked by the group row lookup). A later mock wins over these.
 */
export function tableMocks(
  tables: TableMemoryRepository,
  fields: FieldMemoryRepository,
  visibility: FieldVisibilityService | object = {},
): ServiceMock[] {
  return [
    provide(RowRepository, { sync: async (): Promise<void> => {} }),
    provide(
      SlugService,
      configureServiceTest({
        service: SlugService,
        mocks: [provide(DateContract, new DateFake(TABLE_NOW))],
      }),
    ),
    provide(FieldVisibilityService, visibility),
    provide(TableRepository, tables),
    provide(FieldRepository, fields),
    provide(UserGroupRepository, {
      findActiveIdBySlug: async (): Promise<null> => null,
    }),
  ]
}
