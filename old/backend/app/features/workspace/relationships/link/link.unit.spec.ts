import { RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  permissionFor,
  relationshipFkServiceFor,
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipLinkUseCase from './link.use-case'

type Body = Parameters<WorkspaceRelationshipLinkUseCase['execute']>[0]

function setup(world: RelationshipWorld): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipLinkUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipLinkUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(RelationshipLinkRepository, links),
      provide(RelationshipFkService, {}),
      provide(FieldRepository, {
        findActiveById: async (id: string): Promise<Field | null> =>
          world.fields.find((field) => field._id === id) ?? null,
      }),
      provide(PermissionService, permissionFor(world)),
    ],
  })
  return { definitions, links, useCase }
}

/**
 * 1:N (`clientes.tags` single): the link writes the FK on the client row,
 * through the real `RelationshipFkService`. Both rows are the actor's.
 */
function setupFk(hidden: ReadonlyArray<string> = []): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly rows: RowMemoryRepository
  readonly world: RelationshipWorld
  readonly useCase: WorkspaceRelationshipLinkUseCase
} {
  const world = relationshipWorld({ sourceMultiple: false })
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const rows = new RowMemoryRepository()
  rows.seed('clientes', { _id: 'cliente-1', creator: 'user-1', tags: null })
  rows.seed('tags', { _id: 'tag-1', creator: 'user-1' })
  const relationshipFk = relationshipFkServiceFor({
    world,
    links,
    rows,
    hidden,
  })
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipLinkUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(RelationshipLinkRepository, links),
      provide(RelationshipFkService, relationshipFk),
      provide(FieldRepository, {
        findActiveById: async (id: string): Promise<Field | null> =>
          world.fields.find((field) => field._id === id) ?? null,
      }),
      provide(PermissionService, permissionFor(world)),
    ],
  })
  return { definitions, rows, world, useCase }
}

/** The client's FK after the call. */
function fkOf(rows: RowMemoryRepository): unknown {
  return rows.of('clientes').find((row) => row._id === 'cliente-1')?.tags
}

function body(id: string, overrides: Partial<Body> = {}): Body {
  return {
    slug: ROUTE_SLUG,
    id,
    side: RELATIONSHIP_SIDE.SOURCE,
    recordId: 'cliente-1',
    otherId: 'tag-1',
    actor: actorOf('user-1'),
    ...overrides,
  }
}

describe('relationships > link', () => {
  it('links the pair of the N:N pivot after the ones already there', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-0',
      order: 0,
    })

    const result = await useCase.execute(
      body(definition.id, { metadata: { papel: 'dono' } }),
    )

    expect(result.isRight()).toBe(true)
    const stored = await links.findBySide(
      definition.id,
      RELATIONSHIP_SIDE.SOURCE,
      ['cliente-1'],
    )
    expect(stored.map((link) => [link.targetId, link.order])).toEqual([
      ['tag-0', 0],
      ['tag-1', 1],
    ])
    expect(stored[1]?.metadata).toEqual({ papel: 'dono' })
  })

  it('reads the pair from the target side', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    await useCase.execute(
      body(definition.id, {
        slug: 'tags',
        side: RELATIONSHIP_SIDE.TARGET,
        recordId: 'tag-1',
        otherId: 'cliente-1',
      }),
    )

    expect(
      await links.count({
        relationshipId: definition.id,
        sourceId: 'cliente-1',
        targetId: 'tag-1',
      }),
    ).toBe(1)
  })

  it('answers 409 for a pair already linked, adding nothing', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)
    await useCase.execute(body(definition.id))

    const result = await useCase.execute(body(definition.id))

    expect(result.value).toMatchObject({ code: 'RELATIONSHIP_LINK_DUPLICATE' })
    expect(await links.countByRecord(definition.id, 'cliente-1')).toBe(1)
  })

  it('answers 404 for a definition of another table', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { slug: 'pedidos' }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
  })

  it('answers 400 when the side is not the route table', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(
      body(definition.id, { side: RELATIONSHIP_SIDE.TARGET }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'RELATIONSHIP_SIDE_MISMATCH',
    })
    expect(await links.countByRecord(definition.id, 'cliente-1')).toBe(0)
  })

  it('answers 404 when a field of the definition is gone', async () => {
    const world = relationshipWorld()
    const { definitions, useCase } = setup({
      ...world,
      fields: world.fields.slice(0, 1),
    })
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(body(definition.id))

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_FIELD_NOT_FOUND',
    })
  })

  it('answers 403 when the opposite table denies, adding nothing', async () => {
    const world = relationshipWorld({ denied: ['table-tags'] })
    const { definitions, links, useCase } = setup(world)
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(body(definition.id))

    expect(result.value).toMatchObject({ status: 403 })
    expect(await links.countByRecord(definition.id, 'cliente-1')).toBe(0)
  })

  // §4.6: a row the actor cannot read answers exactly like a missing one,
  // on either side of the link.
  it('answers a hidden other row like a missing one, writing no FK', async () => {
    const missing = setupFk()
    const missingDefinition = await seedDefinition(
      missing.definitions,
      missing.world,
    )
    const expected = await missing.useCase.execute(
      body(missingDefinition.id, { otherId: 'tag-404' }),
    )

    const hidden = setupFk(['tag-1'])
    const definition = await seedDefinition(hidden.definitions, hidden.world)
    const result = await hidden.useCase.execute(body(definition.id))

    expect(expected.value).toMatchObject({ code: 'RELATIONSHIP_RESTRICT' })
    expect(result.value).toMatchObject({
      status: Reflect.get(expected.value, 'status'),
      code: Reflect.get(expected.value, 'code'),
      message: Reflect.get(expected.value, 'message'),
    })
    expect(fkOf(hidden.rows)).toBeNull()
  })

  it('answers a hidden route row like a missing one, writing no FK', async () => {
    const missing = setupFk()
    const missingDefinition = await seedDefinition(
      missing.definitions,
      missing.world,
    )
    const expected = await missing.useCase.execute(
      body(missingDefinition.id, { recordId: 'cliente-404' }),
    )

    const hidden = setupFk(['cliente-1'])
    const definition = await seedDefinition(hidden.definitions, hidden.world)
    const result = await hidden.useCase.execute(body(definition.id))

    expect(expected.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_NOT_FOUND',
      message: Reflect.get(expected.value, 'message'),
    })
    expect(fkOf(hidden.rows)).toBeNull()
  })

  it('writes the FK when both rows are readable', async () => {
    const { definitions, rows, world, useCase } = setupFk()
    const definition = await seedDefinition(definitions, world)

    const result = await useCase.execute(body(definition.id))

    expect(result.isRight()).toBe(true)
    expect(String(fkOf(rows))).toBe('tag-1')
  })
})
