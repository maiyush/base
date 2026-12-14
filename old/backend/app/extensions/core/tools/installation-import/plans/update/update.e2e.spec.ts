import { FIELD_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { actorOf } from '#tests/actor-fixtures'
import {
  createIsolatedPair,
  createIsolatedWorkspace,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import InstallationImportPlanUpdateUseCase from './update.use-case'
import { BASE, ImportTestHelpers } from '../../test/helpers.import'

const MISSING = '507f1f77bcf86cd799439011'

/**
 * Editing the plan through the mapping screen.
 *
 * `source.collection` arrived as a free string in the PATCH body and went straight
 * to the source driver: pointing the plan at `users` and asking for the dry-run
 * returned the raw documents of the source installation -- password hashes
 * included, and the `url` with the credentials of the other connections.
 *
 * The plan's `target` was never checked either: `{ id: <_id of the victim table> }`
 * passed, the provisioner added fields to it and the executor wrote rows with the
 * native driver. The guard stack is `Auth + USE_INSTALLATION_IMPORT +
 * ExtensionActive` -- an **area** capability, which says nothing about WHICH table
 * receives field and row.
 */
describe('E2E Installation Import Plan Update', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function update(
    actor: IsolatedWorkspace,
    id: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .patch(`${BASE}/plans/${id}`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
      .send(body)
  }

  /**
   * A table of another owner in the same environment, without any binding:
   * `permissions: null` leaves `CREATE_FIELD`/`CREATE_ROW` without a binding, and
   * the absence of a binding denies on table actions.
   */
  async function seedVictimTable(target: IsolatedWorkspace): Promise<string> {
    return TenantScope.runWithWorkspaceScope(target.workspace, async () => {
      const field = await stores.fields.create({
        name: 'Salário',
        slug: 'salario',
        type: FIELD_TYPE.TEXT_SHORT,
        multiple: false,
      })

      const table = await stores.tables.create({
        name: 'Salários',
        slug: 'salarios',
        type: 'TABLE',
        style: 'LIST',
        owner: new ObjectId(),
        permissions: null,
        fields: [field._id],
        fieldOrderList: [String(field._id)],
        fieldOrderForm: [String(field._id)],
      })

      return String(table._id)
    })
  }

  it('accepts the body that keeps the collection and the target the plan creates', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'import-plan-same',
      permissionSlugs: ['USE_INSTALLATION_IMPORT'],
    })
    const planId = await ImportTestHelpers.seedPlan(alpha)

    const response = await update(alpha, planId, {
      tables: [ImportTestHelpers.planTable()],
      errorThreshold: 10,
    })

    expect(response.statusCode).toBe(200)
    expect(response.body.errorThreshold).toBe(10)
  })

  it('rejects a collection that is not the one the introspection stored', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'import-plan-alpha',
      permissionSlugs: ['MANAGE_TOOLS', 'USE_INSTALLATION_IMPORT'],
    })
    const planId = await ImportTestHelpers.seedPlan(alpha)

    const response = await update(alpha, planId, {
      tables: [ImportTestHelpers.planTable({ collection: 'users' })],
    })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('IMPORT_PLAN_SOURCE_MISMATCH')
  })

  /**
   * The triage found **three** paths to the same target: `POST /plans` already
   * chooses the target, `PATCH /plans/:id` swaps it, and the provisioner's
   * `ensureTable` reuses a table found **by slug**. This case covers the `PATCH`.
   */
  it('refuses the PATCH that points the plan at a table of another owner', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'import-plan-target',
      permissionSlugs: ['USE_INSTALLATION_IMPORT'],
    })
    const planId = await ImportTestHelpers.seedPlan(alpha)
    const victimId = await seedVictimTable(alpha)

    const response = await update(alpha, planId, {
      tables: [ImportTestHelpers.planTable({ target: { id: victimId } })],
    })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('a plan non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-plan-w', [
      'MANAGE_TOOLS',
      'USE_INSTALLATION_IMPORT',
    ])
    const planId = await ImportTestHelpers.seedPlan(alpha)

    for (const id of [planId, MISSING]) {
      const response = await update(beta, id, {
        tables: [ImportTestHelpers.planTable()],
      })
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_PLAN_NOT_FOUND',
      )
    }
  })

  /**
   * The route reads the plan through the (filtered) store before writing, but the use-case,
   * which is the one that writes, wrote only by `_id`: called from another environment --
   * a worker, another route, a controller that forgets the prior read --, it
   * rewrote someone else's plan and only afterwards answered 404.
   */
  it('the use-case does not write to the plan of another environment', async () => {
    const { alpha, beta } = await createIsolatedPair('import-plan-uc', [
      'MANAGE_TOOLS',
      'USE_INSTALLATION_IMPORT',
    ])
    const planId = await ImportTestHelpers.seedPlan(alpha)

    const useCase = getInstanceByToken<InstallationImportPlanUpdateUseCase>(
      InstallationImportPlanUpdateUseCase,
    )
    const result = await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      useCase.execute({
        id: planId,
        body: { errorThreshold: 1 },
        actor: actorOf(beta.member.user._id),
      }),
    )

    expect(result.isLeft()).toBe(true)
    const stored = await stores.importPlans
      .collection()
      .findOne({ _id: planId })
    expect(stored?.errorThreshold).toBe(50)
  })

  it('a blank id and a body outside the schema are 422', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'import-plan-invalid',
      permissionSlugs: ['USE_INSTALLATION_IMPORT'],
    })

    const blank = await update(alpha, '%20', {})
    const threshold = await update(alpha, MISSING, { errorThreshold: -1 })
    const empty = await update(alpha, MISSING, { tables: [] })

    for (const response of [blank, threshold, empty]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
