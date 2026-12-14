import { RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import type { RelationshipLink } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { IsolatedWorkspace } from '#tests/auth-fixtures'
import { createIsolatedWorkspace } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  PIVOT_CAPABILITIES,
  seedPivotRelationship,
} from '#tests/relationship-api-fixtures'
import { orFail } from '#tests/stores-fixtures'

import { RelationshipLinkMemoryRepository } from './relationship-link.memory.repository'
import RelationshipLinkMongoRepository from './relationship-link.mongo.repository'
import type { RelationshipLinkRepository } from './relationship-link.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4). The registered
 * one answers with the pivot of the driver the suite runs on: the Mongo
 * collection, or the Postgres table of the definition under
 * `TEST_DATA_DRIVER=postgres`. That pivot has an FK to both tables, so every
 * case links the two rows a real N:N relationship was born with.
 */
const IMPLEMENTATIONS = {
  registered: (): RelationshipLinkRepository =>
    getInstanceByToken<RelationshipLinkRepository>(
      RelationshipLinkMongoRepository,
    ),
  memory: (): RelationshipLinkRepository =>
    new RelationshipLinkMemoryRepository(),
} satisfies Record<string, () => RelationshipLinkRepository>

const ANOTHER_RELATIONSHIP = '0000000000000000000000aa'

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RelationshipLinkRepository (%s)',
  (name, make) => {
    let links: RelationshipLinkRepository
    let workspace: IsolatedWorkspace
    let relationshipId: string
    let sourceId: string
    let targetId: string

    function scoped<T>(work: () => Promise<T>): Promise<T> {
      return TenantScope.runWithWorkspaceScope(workspace.workspace, work)
    }

    /** The pair of the seeded relationship, linked through `links`. */
    async function link(order = 0): Promise<RelationshipLink> {
      return scoped(() =>
        links.add({ relationshipId, sourceId, targetId, order }),
      )
    }

    beforeEach(async () => {
      await resetTableSuite({
        dynamic: true,
        relationships: true,
        workspaces: true,
      })
      workspace = await createIsolatedWorkspace({
        slug: `link-contract-${name}`,
        permissionSlugs: PIVOT_CAPABILITIES,
      })
      const seeded = await seedPivotRelationship(workspace, 'Contrato')
      relationshipId = seeded.relationshipId
      const registered = IMPLEMENTATIONS.registered()
      const seededLink = await orFail(
        scoped(() => registered.findById(relationshipId, seeded.linkId)),
      )
      sourceId = seededLink.sourceId
      targetId = seededLink.targetId
      // Every case starts with an empty pivot, on both implementations.
      await scoped(() => registered.deleteByRelationship(relationshipId))
      links = make()
    })

    it('add then findById returns the link as stored', async () => {
      const created = await scoped(() =>
        links.add({
          relationshipId,
          sourceId,
          targetId,
          order: 3,
          metadata: { papel: 'dono' },
        }),
      )

      const found = await scoped(() =>
        links.findById(relationshipId, created._id),
      )

      expect(found).toMatchObject({
        _id: created._id,
        relationshipId,
        sourceId,
        targetId,
        order: 3,
        metadata: { papel: 'dono' },
      })
    })

    it('does not find a link through another relationship', async () => {
      const created = await link()

      expect(
        await scoped(() => links.findById(ANOTHER_RELATIONSHIP, created._id)),
      ).toBeNull()
    })

    it('counts by the pair, by one side and by the record', async () => {
      await link()

      expect(
        await scoped(() => links.count({ relationshipId, sourceId, targetId })),
      ).toBe(1)
      expect(
        await scoped(() => links.count({ relationshipId, targetId })),
      ).toBe(1)
      expect(
        await scoped(() => links.countByRecord(relationshipId, sourceId)),
      ).toBe(1)
      expect(
        await scoped(() => links.countByRecord(relationshipId, targetId)),
      ).toBe(1)
    })

    it('finds by side and lists the linked ids of each side', async () => {
      const created = await link()

      const bySource = await scoped(() =>
        links.findBySide(relationshipId, RELATIONSHIP_SIDE.SOURCE, [sourceId]),
      )
      const byTarget = await scoped(() =>
        links.findBySide(relationshipId, RELATIONSHIP_SIDE.TARGET, [sourceId]),
      )

      expect(bySource.map((item) => item._id)).toEqual([created._id])
      expect(byTarget).toEqual([])
      expect(
        await scoped(() =>
          links.linkedIds(relationshipId, RELATIONSHIP_SIDE.TARGET),
        ),
      ).toEqual([targetId])
    })

    it('pages the links of a side', async () => {
      await link()

      expect(
        await scoped(() =>
          links.findBySide(
            relationshipId,
            RELATIONSHIP_SIDE.SOURCE,
            [sourceId],
            { skip: 1, limit: 1 },
          ),
        ),
      ).toEqual([])
    })

    it('reads a relationship with no link (or no pivot) as empty', async () => {
      expect(
        await scoped(() =>
          links.count({ relationshipId: ANOTHER_RELATIONSHIP }),
        ),
      ).toBe(0)
      expect(
        await scoped(() =>
          links.findBySide(ANOTHER_RELATIONSHIP, RELATIONSHIP_SIDE.SOURCE, [
            sourceId,
          ]),
        ),
      ).toEqual([])
      expect(
        await scoped(() =>
          links.linkedIds(ANOTHER_RELATIONSHIP, RELATIONSHIP_SIDE.SOURCE),
        ),
      ).toEqual([])
    })

    it('moves a link only inside its relationship', async () => {
      const created = await link()

      await scoped(() => links.setOrder(ANOTHER_RELATIONSHIP, created._id, 9))
      await scoped(() => links.setOrder(relationshipId, created._id, 4))

      expect(
        (await scoped(() => links.findById(relationshipId, created._id)))
          ?.order,
      ).toBe(4)
    })

    it('deletes by id only inside its relationship', async () => {
      const created = await link()

      await scoped(() => links.deleteById(ANOTHER_RELATIONSHIP, created._id))
      expect(
        await scoped(() => links.findById(relationshipId, created._id)),
      ).not.toBeNull()

      await scoped(() => links.deleteById(relationshipId, created._id))
      expect(
        await scoped(() => links.findById(relationshipId, created._id)),
      ).toBeNull()
    })

    it('deletes every link of a record, on either side', async () => {
      await link()

      await scoped(() => links.deleteByRecord(relationshipId, targetId))

      expect(
        await scoped(() => links.countByRecord(relationshipId, sourceId)),
      ).toBe(0)
    })

    it('deletes every link of the relationship', async () => {
      await link()

      await scoped(() => links.deleteByRelationship(relationshipId))

      expect(await scoped(() => links.count({ relationshipId }))).toBe(0)
    })
  },
)
