import { USER_STATUS } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type {
  BpmElement,
  PublishedBpmProcess,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import { stores } from '#tests/stores-fixtures'

import { BpmProcessMemoryRepository } from './bpm-process.memory.repository'
import BpmProcessMongoRepository from './bpm-process.mongo.repository'
import type { BpmProcessRepository } from './bpm-process.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): BpmProcessRepository =>
    getInstanceByToken<BpmProcessRepository>(BpmProcessMongoRepository),
  memory: (): BpmProcessRepository => new BpmProcessMemoryRepository(),
} satisfies Record<string, () => BpmProcessRepository>

// Real accounts: the Mongo read loads the owner (as the grid shows it), and a
// reference to nobody comes back `null`.
let ALICE = ''
let BOB = ''

/** The owner id, loaded (Mongo, as the grid shows it) or not (memory). */
function ownerOf(process: PublishedBpmProcess | null): string | null {
  if (!process) return null
  if (typeof process.owner === 'string') return process.owner
  return String(process.owner._id)
}

const ELEMENT: BpmElement = {
  bpmnId: 'Task_1',
  type: 'userTask',
  name: 'Abrir',
  enabled: true,
  config: {
    tableId: null,
    tableSlug: 'pedidos',
    action: 'both',
    formSchema: null,
    kind: null,
    sourceBpmnId: null,
    dmnXml: null,
  },
  methodKey: null,
  mappedAt: null,
}

async function seedAccount(name: string): Promise<string> {
  const account = await stores.users.create({
    name,
    email: `${name}-${new ObjectId().toHexString()}@example.com`,
    password: 'hash-irrelevante',
    status: USER_STATUS.ACTIVE,
  })
  return account._id.toString()
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'BpmProcessRepository (%s)',
  (_name, make) => {
    let processes: BpmProcessRepository

    beforeEach(async () => {
      await stores.bpmProcess.collection().deleteMany({})
      ALICE = await seedAccount('alice')
      BOB = await seedAccount('bob')
      processes = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    function seed(title: string, owner = ALICE): Promise<PublishedBpmProcess> {
      return inPlane(() => processes.create({ title, xml: '<x/>', owner }))
    }

    it('create then findOwned, and nothing for another owner', async () => {
      const created = await seed('Compras')

      const found = await inPlane(() =>
        processes.findOwned({ id: created._id, owner: ALICE }),
      )

      expect(found).toMatchObject({
        _id: created._id,
        title: 'Compras',
        xml: '<x/>',
        trashed: false,
      })
      expect(ownerOf(found)).toBe(ALICE)
      expect(
        await inPlane(() =>
          processes.findOwned({ id: created._id, owner: BOB }),
        ),
      ).toBeNull()
    })

    it('pages the owner live processes by title, with search and count', async () => {
      await seed('Compras')
      await seed('Vendas')
      await seed('Contas')
      await seed('Alheio', BOB)

      const page = await inPlane(() =>
        processes.pageMatching({
          owner: ALICE,
          trashed: false,
          sort: { title: 'asc' },
          skip: 0,
          limit: 2,
        }),
      )
      const found = await inPlane(() =>
        processes.pageMatching({
          owner: ALICE,
          trashed: false,
          search: 'vend',
          sort: { title: 'asc' },
          skip: 0,
          limit: 10,
        }),
      )

      expect(page.map((process) => process.title)).toEqual([
        'Compras',
        'Contas',
      ])
      expect(found.map((process) => process.title)).toEqual(['Vendas'])
      expect(
        await inPlane(() =>
          processes.countMatching({ owner: ALICE, trashed: false }),
        ),
      ).toBe(3)
    })

    it('updates title and XML of the owner live process only', async () => {
      const created = await seed('Compras')

      const updated = await inPlane(() =>
        processes.updateOwned(
          { id: created._id, owner: ALICE },
          { title: 'Compras 2', xml: '<y/>' },
        ),
      )
      const foreign = await inPlane(() =>
        processes.updateOwned(
          { id: created._id, owner: BOB },
          { title: 'x', xml: '<z/>' },
        ),
      )

      expect(updated).toMatchObject({ title: 'Compras 2', xml: '<y/>' })
      expect(foreign).toBeNull()
    })

    it('trash, restore and delete follow the trash state', async () => {
      const created = await seed('Compras')
      const owned = { id: created._id, owner: ALICE }
      const at = new Date('2026-10-01T00:00:00Z')

      expect(
        await inPlane(() => processes.deleteTrashedOwned(owned)),
      ).toBeNull()
      expect(
        await inPlane(() => processes.setTrashedOwned(owned, true, at)),
      ).not.toBeNull()
      expect(
        await inPlane(() => processes.setTrashedOwned(owned, true, at)),
      ).toBeNull()
      expect(await inPlane(() => processes.findOwned(owned))).toBeNull()
      expect(
        await inPlane(() =>
          processes.countMatching({ owner: ALICE, trashed: true }),
        ),
      ).toBe(1)
      expect(
        await inPlane(() => processes.setTrashedOwned(owned, false, null)),
      ).not.toBeNull()
      await inPlane(() => processes.setTrashedOwned(owned, true, at))
      expect(
        await inPlane(() => processes.deleteTrashedOwned(owned)),
      ).not.toBeNull()
      expect(
        await inPlane(() =>
          processes.countMatching({ owner: ALICE, trashed: true }),
        ),
      ).toBe(0)
    })

    it('saveElements then findOwnedDiagram brings the elements back', async () => {
      const created = await seed('Compras')

      await inPlane(() => processes.saveElements(created._id, [ELEMENT]))
      const diagram = await inPlane(() =>
        processes.findOwnedDiagram({ id: created._id, owner: ALICE }),
      )

      expect(diagram).toEqual({
        id: created._id,
        xml: '<x/>',
        elements: [ELEMENT],
      })
      expect(
        await inPlane(() =>
          processes.findOwnedDiagram({ id: created._id, owner: BOB }),
        ),
      ).toBeNull()
    })
  },
)
