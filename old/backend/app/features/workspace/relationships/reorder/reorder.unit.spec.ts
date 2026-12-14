import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import RelationshipService from '#services/relationship/relationship.service'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipReorderUseCase from './reorder.use-case'

function setup(world: RelationshipWorld): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipReorderUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipReorderUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(RelationshipLinkRepository, links),
    ],
  })
  return { definitions, links, useCase }
}

describe('relationships > reorder', () => {
  it('writes the new position of each N:N link of the relationship', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    const first = await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })
    const second = await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-2',
      order: 1,
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: ROUTE_SLUG,
      id: definition.id,
      items: [
        { linkId: first._id, order: 1 },
        { linkId: second._id, order: 0 },
      ],
    })

    expect(result.isRight()).toBe(true)
    expect((await links.findById(definition.id, first._id))?.order).toBe(1)
    expect((await links.findById(definition.id, second._id))?.order).toBe(0)
  })

  it('leaves a link of another relationship where it was', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    const other = await seedDefinition(definitions, world, { name: 'Outro' })
    const foreign = await links.add({
      relationshipId: other.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })

    await useCase.execute({
      locale: 'pt-BR',
      slug: ROUTE_SLUG,
      id: definition.id,
      items: [{ linkId: foreign._id, order: 5 }],
    })

    expect((await links.findById(other.id, foreign._id))?.order).toBe(0)
  })

  it('answers 422 for a relationship with no pivot', async () => {
    const world = relationshipWorld({ targetMultiple: false })
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: ROUTE_SLUG,
      id: definition.id,
      items: [],
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'RELATIONSHIP_ORDER_UNSUPPORTED',
    })
  })

  it('answers 404 for a definition of another table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'pedidos',
      id: definition.id,
      items: [],
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
  })
})
