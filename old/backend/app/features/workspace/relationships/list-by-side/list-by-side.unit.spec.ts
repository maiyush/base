import { RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipListBySideUseCase from './list-by-side.use-case'

type Query = Parameters<WorkspaceRelationshipListBySideUseCase['execute']>[0]

function setup(world: RelationshipWorld): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipListBySideUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipListBySideUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(RelationshipFkService, {}),
      provide(RelationshipLinkRepository, links),
    ],
  })
  return { definitions, links, useCase }
}

function query(id: string, overrides: Partial<Query> = {}): Query {
  return {
    locale: 'pt-BR',
    slug: ROUTE_SLUG,
    id,
    side: RELATIONSHIP_SIDE.SOURCE,
    recordId: 'cliente-1',
    page: 1,
    perPage: 2,
    ...overrides,
  }
}

describe('relationships > list-by-side', () => {
  it('pages the N:N links of the record by position, with the total', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    for (const [targetId, order] of [
      ['tag-c', 2],
      ['tag-a', 0],
      ['tag-b', 1],
    ] as const)
      await links.add({
        relationshipId: definition.id,
        sourceId: 'cliente-1',
        targetId,
        order,
      })
    await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-2',
      targetId: 'tag-a',
      order: 0,
    })

    const result = await useCase.execute(query(definition.id, { page: 2 }))

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.data.map((link) => link.targetId)).toEqual(['tag-c'])
    expect(result.value.meta).toMatchObject({ total: 3, page: 2, perPage: 2 })
  })

  it('answers 400 when the side is not the route table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      query(definition.id, { side: RELATIONSHIP_SIDE.TARGET }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'RELATIONSHIP_SIDE_MISMATCH',
    })
  })

  it('answers 404 for a definition of another table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      query(definition.id, { slug: 'pedidos' }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
  })
})
