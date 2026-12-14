import {
  left,
  right,
  RELATIONSHIP_ON_DELETE,
  ACCESS_DENIAL,
  ROW_ACCESS_REFUSAL,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  RelationshipDefinition as RelationshipDefinitionRecord,
  RelationshipEndpoint,
  RelationshipOnDelete,
  Table,
  RelationshipBindRefusal,
  Row,
  RowNotFound,
  TableIdDenial,
} from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import type { ServiceMock } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import type { RelationshipDefinitionCreateInput } from '#domain/relationship-definition/relationship-definition.entity'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import type { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import type { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import type { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import type { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import type { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { provide } from '#tests/di-fixtures'

/** The instant every relationship unit spec runs at. */
export const RELATIONSHIP_NOW = new Date('2026-10-16T12:00:00Z')

/** The route table of the specs: `clientes`, the source end. */
export const ROUTE_SLUG = 'clientes'

/**
 * Two tables, each with the RELATIONSHIP field of one end: `clientes.tags`
 * (source) and `tags.clientes` (target). Both `multiple` is N:N, the only
 * cardinality with a pivot.
 */
export type RelationshipWorld = {
  readonly tables: ReadonlyArray<Table>
  readonly fields: ReadonlyArray<Field>
  readonly source: RelationshipEndpoint
  readonly target: RelationshipEndpoint
  /** Tables whose id the actor is denied on. */
  readonly denied: ReadonlyArray<string>
}

export function relationshipWorld(
  options: {
    readonly sourceMultiple?: boolean
    readonly targetMultiple?: boolean
    readonly sourceRequired?: boolean
    readonly targetRequired?: boolean
    readonly denied?: ReadonlyArray<string>
  } = {},
): RelationshipWorld {
  const sourceField = FieldFactory.makeRelationshipField(
    {
      table: { _id: 'table-tags', slug: 'tags' },
      field: { _id: 'field-nome-tag', slug: 'nome' },
      order: 'asc',
    },
    {
      _id: 'field-tags',
      slug: 'tags',
      multiple: options.sourceMultiple ?? true,
      required: options.sourceRequired ?? false,
    },
  )
  const targetField = FieldFactory.makeRelationshipField(
    {
      table: { _id: 'table-clientes', slug: 'clientes' },
      field: { _id: 'field-nome-cliente', slug: 'nome' },
      order: 'asc',
    },
    {
      _id: 'field-clientes',
      slug: 'clientes',
      multiple: options.targetMultiple ?? true,
      required: options.targetRequired ?? false,
    },
  )
  return {
    tables: [
      TableFactory.makeTable({
        _id: 'table-clientes',
        slug: 'clientes',
        fields: [sourceField],
      }),
      TableFactory.makeTable({
        _id: 'table-tags',
        slug: 'tags',
        fields: [targetField],
      }),
    ],
    fields: [sourceField, targetField],
    source: {
      table: { _id: 'table-clientes', slug: 'clientes' },
      field: { _id: 'field-tags', slug: 'tags' },
      visible: true,
      label: 'Clientes',
    },
    target: {
      table: { _id: 'table-tags', slug: 'tags' },
      field: { _id: 'field-clientes', slug: 'clientes' },
      visible: true,
      label: 'Tags',
    },
    denied: options.denied ?? [],
  }
}

/** A live definition between the two ends of `world`, in the repository. */
export async function seedDefinition(
  definitions: RelationshipDefinitionMemoryRepository,
  world: RelationshipWorld,
  overrides: Partial<RelationshipDefinitionCreateInput> = {},
): Promise<RelationshipDefinition> {
  const definition = RelationshipDefinition.create({
    id: definitions.nextId(),
    name: 'Etiquetas',
    source: world.source,
    target: world.target,
    onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
    createdAt: RELATIONSHIP_NOW,
    ...overrides,
  })
  await definitions.create(definition)
  return definition
}

/**
 * The real `RelationshipService` over the links in memory, with the tables
 * and fields of `world` standing in for the other modules.
 */
export function relationshipServiceFor(
  world: RelationshipWorld,
  links: RelationshipLinkMemoryRepository,
): RelationshipService {
  return configureServiceTest({
    service: RelationshipService,
    mocks: [
      provide(RelationshipLinkRepository, links),
      provide(FieldRepository, {
        findActiveById: async (id: string): Promise<Field | null> =>
          world.fields.find((field) => field._id === id) ?? null,
      }),
      provide(TableRepository, {
        activeDetail: async (id: string): Promise<Table | null> =>
          world.tables.find((table) => table._id === id) ?? null,
      }),
    ],
  })
}

/** The permission check of another table: refused for the `denied` ones. */
export function permissionFor(world: RelationshipWorld): {
  readonly accessToTableId: (input: {
    readonly tableId: string
  }) => Promise<Either<TableIdDenial, Table | null>>
} {
  return {
    accessToTableId: async (input: {
      readonly tableId: string
    }): Promise<Either<TableIdDenial, Table | null>> => {
      if (world.denied.includes(input.tableId))
        return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
      return right(
        world.tables.find((table) => table._id === input.tableId) ?? null,
      )
    },
  }
}

/** The read guard at its boundary: the `hidden` row ids read as missing. */
export function readGuardHiding(hidden: ReadonlyArray<string>): {
  readonly readableParentRow: (input: {
    readonly row: Row | null
  }) => Promise<Either<RowNotFound, Row>>
} {
  return {
    readableParentRow: async (input: {
      readonly row: Row | null
    }): Promise<Either<RowNotFound, Row>> => {
      if (!input.row || hidden.includes(String(input.row._id)))
        return left({ code: ROW_ACCESS_REFUSAL.ROW_NOT_FOUND })
      return right(input.row)
    },
  }
}

/**
 * The real `RelationshipFkService` over the rows in memory, with the tables of
 * `world` and the read guard hiding the `hidden` row ids.
 */
export function relationshipFkServiceFor(input: {
  readonly world: RelationshipWorld
  readonly links: RelationshipLinkMemoryRepository
  readonly rows: RowMemoryRepository
  readonly hidden?: ReadonlyArray<string>
}): RelationshipFkService {
  return configureServiceTest({
    service: RelationshipFkService,
    mocks: [
      provide(TableRepository, {
        activeDetail: async (id: string): Promise<Table | null> =>
          input.world.tables.find((table) => table._id === id) ?? null,
      }),
      provide(
        RelationshipService,
        relationshipServiceFor(input.world, input.links),
      ),
      provide(PermissionService, permissionFor(input.world)),
      provide(RelationshipLinkRepository, input.links),
      provide(RowRepository, input.rows),
      provide(DateContract, new DateFake(RELATIONSHIP_NOW)),
      provide(RowAccessGuardService, readGuardHiding(input.hidden ?? [])),
    ],
  })
}

/**
 * The materialization at its boundary: binding answers `refusal` when one
 * is given. What it writes on the fields is its own spec's business.
 */
export function materializationFor(refusal?: RelationshipBindRefusal): {
  readonly bindDefinition: () => Promise<Either<RelationshipBindRefusal, null>>
  readonly unbindDefinition: (
    definition: RelationshipDefinitionRecord,
  ) => Promise<void>
  readonly syncOnDelete: (
    definition: RelationshipDefinitionRecord,
  ) => Promise<void>
} {
  return {
    bindDefinition: async (): Promise<
      Either<RelationshipBindRefusal, null>
    > => {
      if (refusal) return left(refusal)
      return right(null)
    },
    unbindDefinition: async (): Promise<void> => {},
    syncOnDelete: async (): Promise<void> => {},
  }
}

/** The pivot DDL is the row driver's: nothing to do in memory. */
export const TABLE_LIFECYCLE = {
  ensurePivot: async (): Promise<void> => {},
  dropPivot: async (): Promise<void> => {},
}

/**
 * The dependencies of the materialization base a relationship spec does not read,
 * as empty doubles. They go before the spec's own mocks: a later mock wins.
 */
export function materializationMocks(): ServiceMock[] {
  return [
    provide(TableRepository, {}),
    provide(RowRepository, {}),
    provide(SlugService, {}),
    provide(FieldRepository, {}),
    provide(PermissionService, {}),
    provide(RelationshipDefinitionRepository, {}),
    provide(TableLifecycleService, TABLE_LIFECYCLE),
    provide(DateContract, new DateFake(RELATIONSHIP_NOW)),
    provide(UnitOfWork, new MemoryUnitOfWork()),
  ]
}

/**
 * The use-case with the materialization it inherits answered by `stub`
 * (`materializationFor`): what binding writes is the base's own spec business.
 */
export function stubMaterialization<
  T extends RelationshipMaterializationUseCase,
>(useCase: T, stub: ReturnType<typeof materializationFor>): T {
  return Object.assign(useCase, stub)
}

/**
 * An N:N RESTRICT relationship from `table` to `etiquetas`, with every record
 * of `recordIds` linked to one tag: what blocks deleting them
 * (`RelationshipDeletionService`). The two relationship fields land in
 * `fields`, the definition in `definitions` and the links in `links`.
 */
export async function seedRestrictLinks(
  memory: {
    readonly fields: FieldMemoryRepository
    readonly definitions: RelationshipDefinitionMemoryRepository
    readonly links: RelationshipLinkMemoryRepository
  },
  table: Table,
  recordIds: ReadonlyArray<string>,
): Promise<void> {
  const tags = { _id: '00000000000000000000ee01', slug: 'etiquetas' }
  const own = { _id: table._id, slug: table.slug }
  const sourceField = FieldFactory.makeRelationshipField(
    {
      table: tags,
      field: { _id: 'f-etiqueta-nome', slug: 'nome' },
      order: 'asc',
    },
    { _id: `${table._id}-etiquetas`, slug: 'etiquetas', multiple: true },
  )
  const targetField = FieldFactory.makeRelationshipField(
    { table: own, field: { _id: 'f-nome', slug: 'nome' }, order: 'asc' },
    { _id: `${table._id}-registros`, slug: table.slug, multiple: true },
  )
  memory.fields.seed(sourceField)
  memory.fields.seed(targetField)
  const definition = RelationshipDefinition.create({
    id: memory.definitions.nextId(),
    source: {
      table: own,
      field: { _id: sourceField._id, slug: sourceField.slug },
      visible: true,
      label: table.name,
    },
    target: {
      table: tags,
      field: { _id: targetField._id, slug: targetField.slug },
      visible: true,
      label: 'Etiquetas',
    },
    onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
    createdAt: RELATIONSHIP_NOW,
  })
  await memory.definitions.create(definition)
  for (const recordId of recordIds)
    await memory.links.add({
      relationshipId: definition.id,
      sourceId: recordId,
      targetId: '00000000000000000000ee11',
      order: 0,
    })
}

/**
 * A 1:N relationship (CASCADE unless `onDelete` says otherwise):
 * `pedidos.cliente` points at `parent`, and one order per record of
 * `parentIds` is in `pedidos`. Deleting a parent cascades into `pedidos`,
 * which asks the actor's REMOVE_ROW there, or clears `cliente` on SET_NULL
 * (`RelationshipDeletionService`).
 */
export async function seedCascadeChildren(
  memory: {
    readonly tables: TableMemoryRepository
    readonly rows: RowMemoryRepository
    readonly fields: FieldMemoryRepository
    readonly definitions: RelationshipDefinitionMemoryRepository
  },
  parent: Table,
  parentIds: ReadonlyArray<string>,
  onDelete: RelationshipOnDelete = RELATIONSHIP_ON_DELETE.CASCADE,
): Promise<void> {
  const orders = { _id: '00000000000000000000ff01', slug: 'pedidos' }
  const own = { _id: parent._id, slug: parent.slug }
  const customerField = FieldFactory.makeRelationshipField(
    { table: own, field: { _id: 'f-nome', slug: 'nome' }, order: 'asc' },
    { _id: 'f-pedido-cliente', slug: 'cliente', multiple: false },
  )
  const ordersField = FieldFactory.makeRelationshipField(
    {
      table: orders,
      field: { _id: 'f-pedido-nome', slug: 'nome' },
      order: 'asc',
    },
    { _id: `${parent._id}-pedidos`, slug: 'pedidos', multiple: true },
  )
  memory.fields.seed(customerField)
  memory.fields.seed(ordersField)
  memory.tables.seed(
    TableFactory.makeTable({ ...orders, fields: [customerField] }),
  )
  for (const [index, parentId] of parentIds.entries())
    memory.rows.seed('pedidos', {
      _id: `00000000000000000000ff1${index}`,
      cliente: parentId,
      trashedAt: null,
    })
  await memory.definitions.create(
    RelationshipDefinition.create({
      id: memory.definitions.nextId(),
      source: {
        table: orders,
        field: { _id: customerField._id, slug: customerField.slug },
        visible: true,
        label: 'Pedidos',
      },
      target: {
        table: own,
        field: { _id: ordersField._id, slug: ordersField.slug },
        visible: true,
        label: parent.name,
      },
      onDelete,
      createdAt: RELATIONSHIP_NOW,
    }),
  )
}
