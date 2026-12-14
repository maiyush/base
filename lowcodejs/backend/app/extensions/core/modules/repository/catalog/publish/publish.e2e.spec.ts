import { FIELD_NATIVE_LIST, FIELD_TYPE, ROW_STATUS } from '@lowcodejs/shared'
import type { RowWriteDocument } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { REPOSITORY, resetRepository } from '#tests/repository-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * The publisher side of the repository: `GET /catalog` is anonymous (the consumer is
 * another installation's backend), so it only serves published rows of the default
 * environment's `Apps` table, in the public projection, and only when publishing is on.
 */
describe('E2E Repository Catalog Publish', () => {
  beforeEach(async () => {
    await resetRepository()
  })

  function catalog(): supertest.Test {
    return supertest(kernel.server).get(`${REPOSITORY}/catalog`)
  }

  /** Marks the environment as the installation default (or not). */
  async function setDefault(
    workspaceId: string,
    isDefault: boolean,
  ): Promise<void> {
    await stores.workspaces
      .collection()
      .updateOne({ _id: workspaceId }, { $set: { isDefault } })
  }

  /** The MASTER turns publishing on in the default environment Setting (F7-08). */
  async function publishCatalog(workspaceId: string): Promise<void> {
    await stores.settings
      .collection()
      .updateOne(
        { workspace: workspaceId },
        { $set: { REPOSITORY_CATALOG_PUBLISHED: true } },
        { upsert: true },
      )
  }

  /**
   * The publisher side, with the `Apps` table up.
   *
   * The ceiling of 100 was applied **before** the `status` filter: the central read the
   * first 100 rows and only then discarded the drafts. A catalog whose
   * first 100 rows were drafts published zero apps, and the published one on the
   * hundred-and-first row never showed up — without any error.
   */
  async function seedCatalog(
    ownerId: string,
    workspace: { _id: string; dataDatabase: string },
  ): Promise<void> {
    const scope = { ...workspace, storagePrefix: '' }

    await TenantScope.runWithWorkspaceScope(scope, async () => {
      const { table } = await seedTable({
        owner: ownerId,
        slug: 'apps',
        name: 'Apps',
        // The native ones along, as `POST /tables` does: `status` is one of them, and it is
        // by it that the catalog filters.
        fields: [
          ...FIELD_NATIVE_LIST,
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Autor',
            slug: 'autor',
            type: FIELD_TYPE.USER,
          }),
        ],
      })

      const rows = await rowCollection(table)
      // The dynamic collection survives `beforeEach`, which only cleans the system
      // models: without this the catalog piles up the rows of previous
      // runs.
      await rows.deleteMany({})

      const documents: RowWriteDocument[] = []
      for (let index = 0; index < 100; index += 1) {
        documents.push({
          nome: `Rascunho ${index}`,
          status: ROW_STATUS.DRAFT,
          trashedAt: null,
        })
      }
      documents.push({
        nome: 'App publicado',
        autor: ownerId,
        moderacao: 'nota interna',
        status: ROW_STATUS.PUBLISHED,
        trashedAt: null,
      })

      await rows.insertMany(documents)
    })
  }

  it('GET /catalog is anonymous and, without a default environment or the Apps table, answers with a code', async () => {
    // The suite has no default environment (503) and, with it, has no `apps` table
    // (404) — in both cases the route says the reason instead of 500.
    const before = await catalog()
    expect(before.statusCode).toBe(503)
    expect(before.body.code).toBe('REPOSITORY_NO_DEFAULT_WORKSPACE')

    const { workspace } = await createAuthenticatedUser()
    await setDefault(workspace._id, true)
    try {
      // Off by default (F7-08): the anonymous route only publishes with the setting.
      const unpublished = await catalog()
      expect(unpublished.statusCode).toBe(404)
      expect(unpublished.body.code).toBe('REPOSITORY_CATALOG_NOT_PUBLISHED')

      await publishCatalog(workspace._id)
      const missing = await catalog()
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('REPOSITORY_CATALOG_TABLE_NOT_FOUND')
    } finally {
      await setDefault(workspace._id, false)
    }
  })

  it('GET /catalog filters the status in the query, and not after the ceiling', async () => {
    const { user, workspace } = await createAuthenticatedUser()
    await setDefault(workspace._id, true)

    try {
      await publishCatalog(workspace._id)
      await seedCatalog(user._id, workspace)

      const response = await catalog()

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(1)
      expect(response.body.data[0].nome).toBe('App publicado')
      expect(JSON.stringify(response.body)).not.toContain('Rascunho')
    } finally {
      await setDefault(workspace._id, false)
    }
  })

  /**
   * `autor` is a `USER` field, and comes back populated as `UserRef` — which is
   * `{ _id, name, email }`. The route has no authentication at all, so the e-mail
   * of whoever publishes on the central went out to anyone who hit it.
   */
  it('GET /catalog does not expose the author e-mail', async () => {
    const { user, workspace } = await createAuthenticatedUser()
    await setDefault(workspace._id, true)

    try {
      await publishCatalog(workspace._id)
      await seedCatalog(user._id, workspace)

      const response = await catalog()

      expect(response.statusCode).toBe(200)

      const body = JSON.stringify(response.body)
      expect(body).not.toContain(user.email)
      expect(body).not.toContain(user._id)

      // The name stays: it is what the client screen shows, and its `normalize()`
      // keeps reading `autor` the same way.
      expect(response.body.data[0].autor).toEqual([{ name: user.name }])
      // Only the public projection comes out: what the central notes for itself stays there.
      expect(response.body.data[0]).not.toHaveProperty('moderacao')
    } finally {
      await setDefault(workspace._id, false)
    }
  })
})
