import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import PermissionService from '#services/permission/permission.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  materializationFor,
  materializationMocks,
  stubMaterialization,
  permissionFor,
  RELATIONSHIP_NOW,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
  TABLE_LIFECYCLE,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipDeleteUseCase from './delete.use-case'

function setup(world: RelationshipWorld): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipDeleteUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const useCase = stubMaterialization(
    configureServiceTest({
      service: WorkspaceRelationshipDeleteUseCase,
      mocks: [
        ...materializationMocks(),
        provide(RelationshipLinkRepository, links),
        provide(RelationshipDefinitionRepository, definitions),
        provide(TableLifecycleService, TABLE_LIFECYCLE),
        provide(PermissionService, permissionFor(world)),
        provide(DateContract, new DateFake(RELATIONSHIP_NOW)),
      ],
    }),
    materializationFor(),
  )
  return { definitions, links, useCase }
}

describe('relationships > delete', () => {
  it('drops the links and sends the definition to the trash', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      actor: actorOf('user-1'),
    })

    expect(result.isRight()).toBe(true)
    expect(await definitions.findActiveById(definition.id)).toBeNull()
    expect(await links.countByRecord(definition.id, 'cliente-1')).toBe(0)
  })

  it('answers 404 for a definition of another table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute({
      slug: 'pedidos',
      id: definition.id,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
    expect(await definitions.findActiveById(definition.id)).not.toBeNull()
  })

  it('answers 403 when the other table denies, keeping definition and links', async () => {
    const world = relationshipWorld({ denied: ['table-tags'] })
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ status: 403 })
    expect(await definitions.findActiveById(definition.id)).not.toBeNull()
    expect(await links.countByRecord(definition.id, 'cliente-1')).toBe(1)
  })
})
