import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { Workspace } from '#domain/workspace/workspace.entity'
import { stores } from '#tests/stores-fixtures'

import { WorkspaceMemoryRepository } from './workspace.memory.repository'
import WorkspaceMongoRepository from './workspace.mongo.repository'
import type {
  WorkspaceOpening,
  WorkspaceRepository,
} from './workspace.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): WorkspaceRepository =>
    getInstanceByToken<WorkspaceRepository>(WorkspaceMongoRepository),
  memory: (): WorkspaceRepository => new WorkspaceMemoryRepository(),
} satisfies Record<string, () => WorkspaceRepository>

const AT = new Date('2026-10-16T12:00:00Z')

describe.each(Object.entries(IMPLEMENTATIONS))(
  'WorkspaceRepository (%s)',
  (_name, make) => {
    let workspaces: WorkspaceRepository

    beforeEach(async () => {
      await stores.workspaces.collection().deleteMany({})
      workspaces = make()
    })

    async function open(
      overrides: Partial<WorkspaceOpening> = {},
    ): Promise<Workspace> {
      return workspaces.open({
        name: 'Cliente A',
        slug: 'cliente-a',
        description: null,
        owner: new ObjectId().toHexString(),
        isDefault: false,
        installationDatabase: 'lowcode_data',
        ...overrides,
      })
    }

    async function trash(workspace: Workspace): Promise<void> {
      const archived = workspace.archive(AT)
      if (archived.isLeft()) throw new Error(archived.value.code)
      await workspaces.save(workspace)
    }

    it('open stores the workspace with where its data lives', async () => {
      const workspace = await open()

      expect(
        (await workspaces.findById(workspace.id))?.snapshot(),
      ).toMatchObject({
        id: workspace.id,
        name: 'Cliente A',
        slug: 'cliente-a',
        dataDatabase: 'lowcode_data_cliente_a',
        storagePrefix: 'cliente-a/',
        isDefault: false,
        trashed: false,
      })
    })

    it('open refuses a second workspace with the same slug', async () => {
      await open()

      await expect(open()).rejects.toThrow()
      expect(await workspaces.slugs()).toEqual(['cliente-a'])
    })

    it('the active reads leave the trash out; findById and findBySlug do not', async () => {
      const workspace = await open()
      await trash(workspace)

      expect(await workspaces.findActiveById(workspace.id)).toBeNull()
      expect(await workspaces.activeDetail(workspace.id)).toBeNull()
      expect(await workspaces.activeDetailBySlug('cliente-a')).toBeNull()
      expect((await workspaces.findTrashedById(workspace.id))?.id).toBe(
        workspace.id,
      )
      expect(
        (await workspaces.findBySlug('cliente-a'))?.slugConflict(),
      ).toEqual({ code: 'WORKSPACE_SLUG_TRASHED' })
      expect(await workspaces.detail(workspace.id)).toMatchObject({
        _id: workspace.id,
        trashed: true,
        trashedAt: AT,
      })
    })

    it('save writes the edit and the trash state, and answers null when gone', async () => {
      const workspace = await open()
      workspace.edit({ name: 'Outro', description: 'Nova' })

      const written = await workspaces.save(workspace)

      expect(written?.snapshot()).toMatchObject({
        name: 'Outro',
        description: 'Nova',
      })
      await workspaces.delete(workspace.id)
      expect(await workspaces.save(workspace)).toBeNull()
      expect(await workspaces.findById(workspace.id)).toBeNull()
    })

    it('the default reads find the marked one, the active one out of the trash', async () => {
      const workspace = await open({ slug: 'padrao', isDefault: true })
      await open({ slug: 'outro' })

      expect((await workspaces.findDefault())?.id).toBe(workspace.id)
      expect((await workspaces.findActiveDefault())?.id).toBe(workspace.id)

      // A default marked as trashed by hand still holds the mark.
      await workspaces.save(
        Workspace.restore({
          ...workspace.snapshot(),
          trashed: true,
          trashedAt: AT,
        }),
      )
      expect((await workspaces.findDefault())?.id).toBe(workspace.id)
      expect(await workspaces.findActiveDefault()).toBeNull()
    })

    it('a second default is refused, so the old one is unmarked first', async () => {
      const previous = await open({ slug: 'padrao', isDefault: true })
      const next = await open({ slug: 'novo' })

      next.markDefault()
      await expect(workspaces.save(next)).rejects.toThrow()

      previous.unmarkDefault()
      await workspaces.save(previous)
      await workspaces.save(next)
      expect((await workspaces.findDefault())?.id).toBe(next.id)
    })

    it('lists by name, the live ones or the trash', async () => {
      const zeta = await open({ name: 'Zeta', slug: 'z' })
      const alfa = await open({ name: 'alfa', slug: 'a' })
      const gone = await open({ name: 'Beta', slug: 'b' })
      await trash(gone)

      expect(
        (await workspaces.listByName(false)).map((item) => item.name),
      ).toEqual(['alfa', 'Zeta'])
      expect(
        (await workspaces.listByName(true)).map((item) => item.name),
      ).toEqual(['Beta'])
      expect(
        (await workspaces.listActiveByName([zeta.id, gone.id])).map(
          (item) => item.name,
        ),
      ).toEqual(['Zeta'])
      expect(
        (await workspaces.listActive()).map((item) => item.id).sort(),
      ).toEqual([alfa.id, zeta.id].sort())
      expect((await workspaces.slugs()).sort()).toEqual(['a', 'b', 'z'])
    })
  },
)
