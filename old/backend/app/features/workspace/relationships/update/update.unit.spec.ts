import { RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  materializationFor,
  materializationMocks,
  stubMaterialization,
  permissionFor,
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipUpdateUseCase from './update.use-case'

type Body = Parameters<WorkspaceRelationshipUpdateUseCase['execute']>[0]

/** `pedidos.clientes`: a third table an edit can point the target at. */
function withOrders(world: RelationshipWorld): RelationshipWorld {
  const field = FieldFactory.makeRelationshipField(
    {
      table: { _id: 'table-clientes', slug: 'clientes' },
      field: { _id: 'field-nome-cliente', slug: 'nome' },
      order: 'asc',
    },
    { _id: 'field-pedidos-clientes', slug: 'clientes', multiple: true },
  )
  return {
    ...world,
    tables: [
      ...world.tables,
      TableFactory.makeTable({
        _id: 'table-pedidos',
        slug: 'pedidos',
        fields: [field],
      }),
    ],
    fields: [...world.fields, field],
  }
}

const ORDERS_END = {
  table: { _id: 'table-pedidos', slug: 'pedidos' },
  field: { _id: 'field-pedidos-clientes', slug: 'clientes' },
  visible: true,
  label: 'Pedidos',
}

function setup(world: RelationshipWorld = relationshipWorld()): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly useCase: WorkspaceRelationshipUpdateUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const useCase = stubMaterialization(
    configureServiceTest({
      service: WorkspaceRelationshipUpdateUseCase,
      mocks: [
        ...materializationMocks(),
        provide(
          RelationshipService,
          relationshipServiceFor(world, new RelationshipLinkMemoryRepository()),
        ),
        provide(RelationshipDefinitionRepository, definitions),
        provide(PermissionService, permissionFor(world)),
      ],
    }),
    materializationFor(),
  )
  return { definitions, useCase }
}

function body(id: string, overrides: Partial<Body> = {}): Body {
  return { slug: ROUTE_SLUG, id, actor: actorOf('user-1'), ...overrides }
}

describe('relationships > update', () => {
  it('renames and changes the policy, answering the stored definition', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, {
        name: 'Marcadores',
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      }),
    )

    const stored = await definitions.findActiveDocument(definition.id)
    expect(stored).toMatchObject({
      name: 'Marcadores',
      onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      source: world.source,
      target: world.target,
    })
    expect(result.value).toEqual(stored)
  })

  it('points an end at another table, with the slug of the database', async () => {
    const world = withOrders(relationshipWorld())
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, {
        target: { ...ORDERS_END, table: { _id: 'table-pedidos', slug: 'x' } },
      }),
    )

    expect(result.isRight()).toBe(true)
    expect(
      (await definitions.findActiveDocument(definition.id))?.target,
    ).toEqual(ORDERS_END)
  })

  it('answers 404 for a definition of another table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { slug: 'pedidos', name: 'X' }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
  })

  it('answers 404 for an end missing from the workspace, keeping the definition', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { target: ORDERS_END }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    })
    expect(
      (await definitions.findActiveDocument(definition.id))?.target,
    ).toEqual(world.target)
  })

  it('answers 400 when the edit leaves the route table out', async () => {
    const world = withOrders(relationshipWorld())
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { slug: 'tags', target: ORDERS_END }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'RELATIONSHIP_ENDPOINT_MISMATCH',
    })
    expect(
      (await definitions.findActiveDocument(definition.id))?.target,
    ).toEqual(world.target)
  })

  it('answers 403 when the other table denies a new end, before any write', async () => {
    const world = withOrders(relationshipWorld({ denied: ['table-pedidos'] }))
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { target: ORDERS_END }),
    )

    expect(result.value).toMatchObject({ status: 403 })
    expect(
      (await definitions.findActiveDocument(definition.id))?.target,
    ).toEqual(world.target)
  })
})
