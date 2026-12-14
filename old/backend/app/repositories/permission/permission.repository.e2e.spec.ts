import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { Permission } from '#domain/permission/permission.entity'
import { stores } from '#tests/stores-fixtures'

import { PermissionMemoryRepository } from './permission.memory.repository'
import PermissionMongoRepository from './permission.mongo.repository'
import type { PermissionRepository } from './permission.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): PermissionRepository =>
    getInstanceByToken<PermissionRepository>(PermissionMongoRepository),
  memory: (): PermissionRepository => new PermissionMemoryRepository(),
} satisfies Record<string, () => PermissionRepository>

function define(slug: string, name: string): Permission {
  return Permission.define({ slug, name, description: null })
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'PermissionRepository (%s)',
  (_name, make) => {
    let permissions: PermissionRepository

    beforeEach(async () => {
      await stores.permissions.collection().deleteMany({})
      permissions = make()
    })

    it('syncCatalog upserts by slug and lists the live ones by name', async () => {
      await permissions.syncCatalog([
        define('VIEW_TABLE', 'Ver tabela'),
        define('CREATE_ROW', 'Criar registro'),
      ])
      await permissions.syncCatalog([define('VIEW_TABLE', 'Visualizar tabela')])

      expect(
        (await permissions.listActive()).map((permission) => [
          permission.slug,
          permission.name,
        ]),
      ).toEqual([
        ['CREATE_ROW', 'Criar registro'],
        ['VIEW_TABLE', 'Visualizar tabela'],
      ])
    })

    it('answers ids and slugs of the live catalog', async () => {
      await permissions.syncCatalog([
        define('VIEW_TABLE', 'Ver tabela'),
        define('CREATE_ROW', 'Criar registro'),
      ])
      const bySlug = await permissions.activeIdsBySlug()
      const view = bySlug.get('VIEW_TABLE') ?? ''
      const missing = 'ffffffffffffffffffffffff'

      expect(bySlug.size).toBe(2)
      expect(await permissions.activeIdsAmong([view, view, missing])).toEqual(
        new Set([view]),
      )
      expect(await permissions.slugsOfActive([view, missing])).toEqual([
        'VIEW_TABLE',
      ])
    })
  },
)
