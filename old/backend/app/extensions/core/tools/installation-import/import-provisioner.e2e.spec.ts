import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { JobFailure } from '#services/queue-worker/queue-worker.service'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import ImportProvisionerService from './import-provisioner.service'
import type { RunState } from './ir.types'
import type { ResolvedPlanTable } from './plan-resolver.service'

/**
 * `ensureTable` looked the target slug up among active tables only
 * and created the new table on it. A trashed table keeps its row collection,
 * keyed by slug, until purged: the importer became OWNER of those rows.
 */
describe('E2E installation-import > ensureTable slug', () => {
  const provisioner = getInstanceByToken<ImportProvisionerService>(
    ImportProvisionerService,
  )

  function planTable(name: string): ResolvedPlanTable {
    return {
      planTable: {
        source: { id: 'salarios', slug: 'salarios', collection: 'salarios' },
        target: { create: true, name },
        scope: 'table',
        fields: [],
      },
      sourceTable: {
        id: 'salarios',
        name,
        slug: 'salarios',
        description: null,
        collection: 'salarios',
        fieldCount: 0,
        rowCount: 0,
        fields: [],
        samples: [],
      },
      targetTableId: null,
      targetTableName: name,
      targetTableSlug: null,
      mappings: [],
    }
  }

  function runState(userId: string): RunState {
    return {
      jobId: new ObjectId().toString(),
      userId,
      errorThreshold: 50,
      processed: 0,
      imported: 0,
      errorCount: 0,
      errors: [],
      tablesCreated: [],
      fieldsCreated: [],
    }
  }

  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  it('does not reuse the slug of a trashed table', async () => {
    const { user } = await createAuthenticatedUser()
    await stores.tables.create({
      name: 'Salarios',
      slug: 'salarios',
      type: 'TABLE',
      style: 'LIST',
      owner: new ObjectId(),
      permissions: null,
      trashed: true,
      trashedAt: new Date(),
      fieldOrderList: [],
      fieldOrderForm: [],
    })

    const created = await provisioner.ensureTable(
      planTable('Salarios'),
      runState(user._id),
    )

    expect(created.slug).not.toBe('salarios')
  })

  /**
   * The other two ways `ensureTable` lands on an existing table: the plan's
   * `targetTableId`, and the idempotent reuse of an active table with the
   * desired slug. Both reach a table the importer did not create, so both
   * ask for `CREATE_FIELD` and `CREATE_ROW` on it before returning it; the
   * job aborts otherwise.
   */
  describe('existing table access', () => {
    async function seedVictimTable(): Promise<string> {
      const table = await stores.tables.create({
        name: 'Salarios',
        slug: 'salarios',
        type: 'TABLE',
        style: 'LIST',
        owner: new ObjectId(),
        permissions: null,
        fieldOrderList: [],
        fieldOrderForm: [],
      })
      return String(table._id)
    }

    async function importerId(): Promise<string> {
      const { user } = await createAuthenticatedUserInGroup({
        groupSlug: 'importador',
        groupName: 'Importador',
        permissionSlugs: ['USE_INSTALLATION_IMPORT'],
        email: 'importador@lowcodejs.test',
      })
      return String(user._id)
    }

    it('refuses to reuse, by slug, a table the actor cannot write', async () => {
      await seedVictimTable()
      const userId = await importerId()

      await expect(
        provisioner.ensureTable(planTable('Salarios'), runState(userId)),
      ).rejects.toBeInstanceOf(JobFailure)
    })

    it('refuses the plan target id of a table the actor cannot write', async () => {
      const victimId = await seedVictimTable()
      const userId = await importerId()

      await expect(
        provisioner.ensureTable(
          { ...planTable('Outra'), targetTableId: victimId },
          runState(userId),
        ),
      ).rejects.toBeInstanceOf(JobFailure)
    })

    it('reuses, by slug, the table the actor may write', async () => {
      const { user } = await createAuthenticatedUser()
      const first = await provisioner.ensureTable(
        planTable('Clientes'),
        runState(user._id),
      )

      const again = await provisioner.ensureTable(
        planTable('Clientes'),
        runState(user._id),
      )

      expect(String(again._id)).toBe(String(first._id))
    })
  })

  it('keeps the plain slug when nothing holds it', async () => {
    const { user } = await createAuthenticatedUser()

    const created = await provisioner.ensureTable(
      planTable('Clientes'),
      runState(user._id),
    )

    expect(created.slug).toBe('clientes')
  })
})
