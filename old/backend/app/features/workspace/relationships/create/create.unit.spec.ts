import {
  RELATIONSHIP_ON_DELETE,
  ACCESS_DENIAL,
  MATERIALIZATION_REFUSAL,
} from '@lowcodejs/shared'
import type { RelationshipBindRefusal } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import RelationshipService from '#services/relationship/relationship.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  materializationFor,
  materializationMocks,
  stubMaterialization,
  RELATIONSHIP_NOW,
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  TABLE_LIFECYCLE,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipCreateUseCase from './create.use-case'

type Body = Parameters<WorkspaceRelationshipCreateUseCase['execute']>[0]

const WORLD = relationshipWorld()

function setup(refusal?: RelationshipBindRefusal): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly useCase: WorkspaceRelationshipCreateUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const useCase = stubMaterialization(
    configureServiceTest({
      service: WorkspaceRelationshipCreateUseCase,
      mocks: [
        ...materializationMocks(),
        provide(UnitOfWork, new MemoryUnitOfWork()),
        provide(
          RelationshipService,
          relationshipServiceFor(WORLD, new RelationshipLinkMemoryRepository()),
        ),
        provide(RelationshipDefinitionRepository, definitions),
        provide(TableLifecycleService, TABLE_LIFECYCLE),
        provide(DateContract, new DateFake(RELATIONSHIP_NOW)),
      ],
    }),
    materializationFor(refusal),
  )
  return { definitions, useCase }
}

function body(overrides: Partial<Body> = {}): Body {
  return {
    slug: ROUTE_SLUG,
    source: { ...WORLD.source, table: { _id: 'table-clientes', slug: 'x' } },
    target: WORLD.target,
    onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
    actor: actorOf('user-1'),
    ...overrides,
  }
}

describe('relationships > create', () => {
  it('stores the definition with the slugs of the database and the default name', async () => {
    const { definitions, useCase } = setup()

    const result = await useCase.execute(body())

    expect(result.isRight()).toBe(true)
    const [stored] = await definitions.listActive()
    expect(stored).toMatchObject({
      name: 'Clientes ↔ Tags',
      source: WORLD.source,
      target: WORLD.target,
      onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
    })
    expect(result.value).toEqual(stored)
  })

  it('answers 404 for an end missing from the workspace and stores nothing', async () => {
    const { definitions, useCase } = setup()

    const result = await useCase.execute(
      body({
        target: { ...WORLD.target, field: { _id: 'missing', slug: 'x' } },
      }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    })
    expect(await definitions.listActive()).toEqual([])
  })

  it('answers 400 when no end is the route table and stores nothing', async () => {
    const { definitions, useCase } = setup()

    const result = await useCase.execute(body({ slug: 'pedidos' }))

    expect(result.value).toMatchObject({
      status: 400,
      code: 'RELATIONSHIP_ENDPOINT_MISMATCH',
    })
    expect(await definitions.listActive()).toEqual([])
  })

  // Mongo runs without a transaction (DECISIONS #69): the use-case removes the
  // definition it created when the binding refuses or fails.
  it('answers 403 when the fields refuse to bind, and keeps no definition', async () => {
    const { definitions, useCase } = setup({
      denied: ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS,
    })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({ status: 403 })
    expect(await definitions.listActive()).toEqual([])
  })

  it('keeps no definition when binding the fields throws', async () => {
    const { definitions, useCase } = setup()
    Object.assign(useCase, {
      bindDefinition: (): Promise<never> =>
        Promise.reject(new Error('bind failed')),
    })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_RELATIONSHIP_CREATE_ERROR',
    })
    expect(await definitions.listActive()).toEqual([])
  })

  it('answers 404 when a bound field is gone', async () => {
    const { useCase } = setup(MATERIALIZATION_REFUSAL.ENDPOINT_NOT_FOUND)

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    })
  })
})
