import { getInstanceByToken } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { stores } from '#tests/stores-fixtures'

/**
 * The table life cycle in the database the test installation chose. The
 * helpers below went through `dataDb()` — Mongo by construction — and a
 * suite running on Postgres cleaned nothing between the cases.
 */
function lifecycle(): TableLifecycleService {
  return getInstanceByToken<TableLifecycleService>(TableLifecycleService)
}

/**
 * Drops the dynamic collections/tables of the data database — all of them: the
 * collection of a dynamic table is the `slug` itself, so the `table_` that
 * was the default here matched nothing, and the row suites' `resetTableSuite({ dynamic:
 * true })` cleaned no record between the cases.
 */
export async function cleanDynamicCollections(): Promise<void> {
  await lifecycle().dropAll()
}

/** Derruba as tabelas dinamicas de slug conhecido. */
export async function dropDynamicCollections(
  slugs: ReadonlyArray<string>,
): Promise<void> {
  for (const slug of slugs) await lifecycle().drop(slug)
}

/** Any store of `stores`: only the collection's `deleteMany` matters. */
type ResettableStore = {
  collection(): { deleteMany(filter?: object): Promise<unknown> }
}

/**
 * Accounts and groups: the `users`/`userGroups` pair the specs deleted at
 * length in `beforeEach`.
 */
export async function resetUsers(): Promise<void> {
  await stores.users.collection().deleteMany({})
  await stores.userGroups.collection().deleteMany({})
}

/**
 * The suite reset that is not a table one: accounts and groups, plus the collections
 * the spec touches (`resetSuite(stores.menus)`, `resetSuite(stores.validationTokens)`).
 */
export async function resetSuite(
  ...extraStores: ResettableStore[]
): Promise<void> {
  await resetUsers()
  for (const store of extraStores) await store.collection().deleteMany({})
}

/**
 * The reset between cases of a table/field/record suite: the four system
 * collections those routes touch.
 *
 * The suites wrote this block at length, in two variants -- with and without
 * the dynamic collections. Adding a model to the reset required remembering to touch
 * all of them.
 *
 * `dynamic: true` for the **row** suites, which create the table's collection and
 * need to drop it; the table and field ones never create any.
 *
 * `relationships: true` also deletes the relationship definitions and the
 * N:N links; `workspaces: true`, the workspaces and the memberships (suites that
 * create an isolated workspace). With either of the two the groups go away inside
 * `runUnfilteredAcrossWorkspaces`, as the relationship specs did.
 */
export async function resetTableSuite(
  options: {
    dynamic?: boolean
    relationships?: boolean
    workspaces?: boolean
  } = {},
): Promise<void> {
  if (!options.relationships && !options.workspaces) {
    await resetUsers()
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    if (options.dynamic) await cleanDynamicCollections()
    return
  }

  await stores.users.collection().deleteMany({})
  if (options.workspaces) {
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
  }
  await stores.tables.collection().deleteMany({})
  await stores.fields.collection().deleteMany({})
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.userGroups.collection().deleteMany({})
    if (options.relationships) {
      await stores.relationshipDefinitions.collection().deleteMany({})
      await stores.relationshipLinkDocs.collection().deleteMany({})
    }
  })

  if (options.dynamic) await cleanDynamicCollections()
}
