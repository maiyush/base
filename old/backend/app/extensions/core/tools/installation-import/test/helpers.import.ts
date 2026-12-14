import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { expect, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import type { IsolatedWorkspace } from '#tests/auth-fixtures'
import { MONGO_SOURCE } from '#tests/installation-import-fixtures'
import { stores } from '#tests/stores-fixtures'

import MongoConnectionStoreService from '../connection-store.service'
import type { ImportQueueContract } from '../import-queue.contract'
import { ImportQueueFake } from '../import-queue.fake'
import BullMQImportQueueService from '../import-queue.service'
import type { IntrospectionContract } from '../introspection.contract'
import { IntrospectionFake } from '../introspection.fake'
import MongoIntrospectionService from '../introspection.service'
import type { SourceTable } from '../ir.types'
import MongoVersionDetectService from '../version-detect.service'

/** The session cookies supertest carries between requests. */
export type Cookies = string[]

export const BASE = '/tools/installation-import'

/** The legacy source of the suite, from `.env.test.import`. */
export const SOURCE_URL = Env.IMPORT_TEST_SOURCE_URL ?? ''
export const SOURCE_DB = Env.IMPORT_TEST_SOURCE_DB ?? ''

/** What the installation import specs share: the target connection and a planned table. */
export class ImportTestHelpers {
  /**
   * Creates the connection to the legacy source and returns the `_id`. Every case of the
   * plan and apply suites starts here, and both declared this function -- with
   * signatures already different (`Cookies` in one, `string[]` in the other).
   */
  static readonly connect = async (cookies: Cookies): Promise<string> => {
    const response = await supertest(kernel.server)
      .post(`${BASE}/connections`)
      .set('Cookie', cookies)
      .send({ name: 'Legado', url: SOURCE_URL, systemDatabase: SOURCE_DB })

    expect(response.statusCode).toBe(201)
    return response.body._id
  }

  /**
   * A plan table reading `clientes` from the source. `collection` and `target` are
   * what the plan specs vary (a source that is not the introspected one, a foreign target).
   */
  static readonly planTable = (
    overrides: { collection?: string; target?: Record<string, unknown> } = {},
  ): Record<string, unknown> => {
    return {
      source: {
        id: 'clientes',
        slug: 'clientes',
        collection: overrides.collection ?? 'clientes',
      },
      target: overrides.target ?? { create: true, name: 'Clientes' },
      scope: 'table',
      fields: [],
    }
  }

  /**
   * Plan created directly in the model, by the member of `target`: building one through `POST
   * /plans` would require the source installation up, which is another suite.
   */
  static readonly seedPlan = async (
    target: IsolatedWorkspace,
    sourceConnectionId: string = new ObjectId().toString(),
  ): Promise<string> => {
    const plan = await stores.importPlans.create({
      sourceConnectionId,
      targetWorkspace: target.workspace._id,
      owner: target.member.user._id,
      errorThreshold: 50,
      tables: [ImportTestHelpers.planTable()],
      suggestions: {},
    })

    return String(plan._id)
  }

  /**
   * Clears what the e2e specs of the tool seed, and drops the fakes a previous case
   * wired into the kernel.
   */
  static readonly reset = async (): Promise<void> => {
    vi.restoreAllMocks()
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
      await stores.importConnections.collection().deleteMany({})
      await stores.importPlans.collection().deleteMany({})
      await stores.importJobs.collection().deleteMany({})
    })
  }

  /**
   * The source installation in memory, behind the kernel's own introspection: the e2e
   * suite has no legacy Mongo (that is the `import` project), so the specs that need a
   * source table put it in the returned fake.
   */
  static readonly useFakeSource = (): IntrospectionFake => {
    const fake = new IntrospectionFake()
    const real = getInstanceByToken<IntrospectionContract>(
      MongoIntrospectionService,
    )
    vi.spyOn(real, 'listTables').mockImplementation((t, source) =>
      fake.listTables(t, source),
    )
    vi.spyOn(real, 'describeTable').mockImplementation(
      (t, source, tableId, sampleSize) =>
        fake.describeTable(t, source, tableId, sampleSize),
    )
    return fake
  }

  /** The import queue in memory, behind the kernel's own queue: no BullMQ job is born. */
  static readonly useFakeQueue = (): ImportQueueFake => {
    const fake = new ImportQueueFake()
    const real = getInstanceByToken<ImportQueueContract>(
      BullMQImportQueueService,
    )
    vi.spyOn(real, 'enqueue').mockImplementation((payload) =>
      fake.enqueue(payload),
    )
    return fake
  }

  /** The version detection answers a Mongo source without reaching one. */
  static readonly useFakeDetection = (): void => {
    vi.spyOn(
      getInstanceByToken<MongoVersionDetectService>(MongoVersionDetectService),
      'detect',
    ).mockResolvedValue(MONGO_SOURCE)
  }

  /** A source table without fields: the plan that reads it has nothing to map. */
  static readonly sourceTable = (slug = 'clientes'): SourceTable => {
    return {
      id: slug,
      name: 'Clientes',
      slug,
      description: null,
      collection: slug,
      fieldCount: 0,
      rowCount: 3,
      fields: [],
      samples: [],
    }
  }

  /**
   * A saved connection of the member of `target`, in its environment: through the
   * store, which seals the URL, and not through `POST /connections`, which would test
   * the detection against a real source.
   */
  static readonly seedConnection = async (
    target: IsolatedWorkspace,
    name = 'Legado',
  ): Promise<string> => {
    const store = getInstanceByToken<MongoConnectionStoreService>(
      MongoConnectionStoreService,
    )
    const saved = await TenantScope.runWithWorkspaceScope(
      target.workspace,
      () =>
        store.save({
          name,
          url: 'mongodb://legado:senha@legado.example:27017/admin',
          systemDatabase: 'lowcodejs',
          dataDatabase: null,
          owner: target.member.user._id,
          capabilities: MONGO_SOURCE,
        }),
    )
    return saved._id
  }

  /**
   * A job with a failure that carries a source field value, created directly in the
   * model: firing the real import would require the source installation up.
   */
  static readonly seedJob = async (
    target: IsolatedWorkspace,
  ): Promise<string> => {
    const job = await TenantScope.runWithWorkspaceScope(target.workspace, () =>
      stores.importJobs.create({
        planId: new ObjectId(),
        userId: target.member.user._id,
        status: 'failed',
        phase: 'rows',
        errorCount: 1,
        failures: [
          {
            table: 'clientes',
            sourceId: '64f0000000000000000000aa',
            field: 'cpf',
            message: 'CPF inválido: 529.982.247-25',
          },
        ],
      }),
    )

    return String(job._id)
  }
}
