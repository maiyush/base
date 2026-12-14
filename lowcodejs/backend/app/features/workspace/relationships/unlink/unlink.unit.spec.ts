import type { Row, Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import PermissionService from '#services/permission/permission.service'
import RelationshipService from '#services/relationship/relationship.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { RelationshipWorld } from '#tests/relationship-fixtures'
import {
  permissionFor,
  readGuardHiding,
  relationshipFkServiceFor,
  relationshipServiceFor,
  relationshipWorld,
  ROUTE_SLUG,
  seedDefinition,
} from '#tests/relationship-fixtures'

import WorkspaceRelationshipUnlinkUseCase from './unlink.use-case'

function setup(world: RelationshipWorld): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipUnlinkUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipUnlinkUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(RelationshipFkService, {}),
      provide(PermissionService, permissionFor(world)),
      provide(RelationshipLinkRepository, links),
      provide(RowService, {}),
      provide(RowAccessGuardService, {}),
      provide(TableRepository, {}),
    ],
  })
  return { definitions, links, useCase }
}

/**
 * The use-case with the real FK service and the route row read through memory:
 * `hidden` row ids are the ones the actor cannot read. `cliente-1` is someone
 * else's, and on 1:N (`sourceMultiple: false`) it keeps the FK to `tag-1`.
 */
function setupGuarded(
  world: RelationshipWorld,
  hidden: ReadonlyArray<string>,
): {
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly rows: RowMemoryRepository
  readonly useCase: WorkspaceRelationshipUnlinkUseCase
} {
  const definitions = new RelationshipDefinitionMemoryRepository()
  const links = new RelationshipLinkMemoryRepository()
  const rows = new RowMemoryRepository()
  rows.seed('clientes', { _id: 'cliente-1', creator: 'user-2', tags: 'tag-1' })
  rows.seed('tags', { _id: 'tag-1', creator: 'user-2' })
  const useCase = configureServiceTest({
    service: WorkspaceRelationshipUnlinkUseCase,
    mocks: [
      provide(RelationshipService, relationshipServiceFor(world, links)),
      provide(RelationshipDefinitionRepository, definitions),
      provide(
        RelationshipFkService,
        relationshipFkServiceFor({ world, links, rows, hidden }),
      ),
      provide(PermissionService, permissionFor(world)),
      provide(RelationshipLinkRepository, links),
      provide(RowService, {
        findOne: async (input: {
          readonly table: Table
          readonly query: { readonly _id: string }
        }): Promise<Row | null> =>
          rows.findOne(input.table, { filter: input.query }),
      }),
      provide(RowAccessGuardService, {
        ...readGuardHiding(hidden),
        ownsRow: (row: Row, actorUserId?: string): boolean =>
          row.creator === actorUserId,
      }),
      provide(TableRepository, {
        activeDetailBySlug: async (slug: string): Promise<Table | null> =>
          world.tables.find((table) => table.slug === slug) ?? null,
      }),
    ],
  })
  return { definitions, links, rows, useCase }
}

async function seedLinked(world: RelationshipWorld): Promise<{
  readonly definitions: RelationshipDefinitionMemoryRepository
  readonly links: RelationshipLinkMemoryRepository
  readonly useCase: WorkspaceRelationshipUnlinkUseCase
  readonly relationshipId: string
  readonly linkId: string
}> {
  const { definitions, links, useCase } = setup(world)
  const definition = await seedDefinition(definitions, world)
  const link = await links.add({
    relationshipId: definition.id,
    sourceId: 'cliente-1',
    targetId: 'tag-1',
    order: 0,
  })
  return {
    definitions,
    links,
    useCase,
    relationshipId: definition.id,
    linkId: link._id,
  }
}

describe('relationships > unlink', () => {
  it('removes the N:N link', async () => {
    const { links, useCase, relationshipId, linkId } =
      await seedLinked(relationshipWorld())

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: relationshipId,
      linkId,
      actor: actorOf('user-1'),
    })

    expect(result.isRight()).toBe(true)
    expect(await links.findById(relationshipId, linkId)).toBeNull()
  })

  it('answers 400 when the last link of a required side would go, keeping it', async () => {
    const { links, useCase, relationshipId, linkId } = await seedLinked(
      relationshipWorld({ sourceRequired: true }),
    )

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: relationshipId,
      linkId,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'RELATIONSHIP_REQUIRED',
    })
    expect(await links.findById(relationshipId, linkId)).not.toBeNull()
  })

  it('answers 404 for a link of another relationship, keeping it', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase, relationshipId, linkId } =
      await seedLinked(world)
    const other = await seedDefinition(definitions, world, { name: 'Outro' })

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: other.id,
      linkId,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_LINK_NOT_FOUND',
    })
    expect(await links.findById(relationshipId, linkId)).not.toBeNull()
  })

  it('answers 404 for a definition of another table', async () => {
    const { useCase, relationshipId, linkId } =
      await seedLinked(relationshipWorld())

    const result = await useCase.execute({
      slug: 'pedidos',
      id: relationshipId,
      linkId,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_NOT_FOUND',
    })
  })

  it('answers 403 when the opposite table denies, keeping the link', async () => {
    const { links, useCase, relationshipId, linkId } = await seedLinked(
      relationshipWorld({ denied: ['table-tags'] }),
    )

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: relationshipId,
      linkId,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ status: 403 })
    expect(await links.findById(relationshipId, linkId)).not.toBeNull()
  })

  // §4.6: a row the actor cannot read answers exactly like a missing one.
  it('answers a hidden FK owner row like a missing link, keeping the FK', async () => {
    const world = relationshipWorld({ sourceMultiple: false })
    const { definitions, rows, useCase } = setupGuarded(world, ['cliente-1'])
    const definition = await seedDefinition(definitions, world)

    const missing = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      linkId: 'cliente-404',
      actor: actorOf('user-1'),
    })
    const hidden = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      linkId: 'cliente-1',
      actor: actorOf('user-1'),
    })

    expect(missing.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_LINK_NOT_FOUND',
    })
    expect(hidden.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_LINK_NOT_FOUND',
      message: Reflect.get(missing.value ?? {}, 'message'),
    })
    expect(rows.of('clientes')[0]?.tags).toBe('tag-1')
  })

  it('answers own-only on a hidden route row like a missing link, keeping it', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setupGuarded(world, ['cliente-1'])
    const definition = await seedDefinition(definitions, world)
    const link = await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })

    const missing = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      linkId: 'link-404',
      actor: actorOf('user-1'),
      __ownOnly: true,
    })
    const hidden = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      linkId: link._id,
      actor: actorOf('user-1'),
      __ownOnly: true,
    })

    expect(missing.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_LINK_NOT_FOUND',
    })
    expect(hidden.value).toMatchObject({
      status: 404,
      code: 'RELATIONSHIP_LINK_NOT_FOUND',
      message: Reflect.get(missing.value ?? {}, 'message'),
    })
    expect(await links.findById(definition.id, link._id)).not.toBeNull()
  })

  it('keeps 403 own-only on a readable route row of someone else', async () => {
    const world = relationshipWorld()
    const { definitions, links, useCase } = setupGuarded(world, [])
    const definition = await seedDefinition(definitions, world)
    const link = await links.add({
      relationshipId: definition.id,
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
    })

    const result = await useCase.execute({
      slug: ROUTE_SLUG,
      id: definition.id,
      linkId: link._id,
      actor: actorOf('user-1'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
  })
})
