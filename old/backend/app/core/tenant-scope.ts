/**
 * Workspace scope of the current execution; `ScopedCollection` is what applies it.
 *
 * The problem this solves: with data from different customers in the same
 * collection, **every** query must filter by workspace. Doing that by hand in
 * ~200 places has the wrong failure mode: forgetting a filter breaks nothing,
 * it just delivers the wrong customer's data, with no symptom.
 *
 * Here the filter is applied by `ScopedCollection` and the failure is **closed**: a
 * scoped model queried without a workspace in the context throws. Forgetting now
 * breaks instead of leaking.
 *
 * A module, not a service: `ScopedCollection` reads the scope on every operation, and
 * `repositories/shared/database.ts` reads it outside a request (script, seeder), before the
 * DI container exists. Same documented exception as `core/controllers.ts`
 * and `core/di-registry.ts`.
 */

import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * The three planes an execution can be in. The distinction matters because
 * "installation" **is** a legitimate data plane, not the absence of one:
 *
 *   `installation`: the installation that already ran before environments existed.
 *     Its data stays with `workspace: null`, and the filter looks for exactly
 *     that. It is where the request lands when no environment is active.
 *   `workspace`:    a specific environment, filtered by its id.
 *   `unfiltered`:   maintenance, sees the installation **and** all environments at
 *     once. Only migration, seeder, a worker sweeping a queue and the loader.
 *
 * `dataDatabase` travels along so `dataDb()` resolves the database of the
 * dynamic collections without receiving a parameter. `null` = the installation's
 * `DB_DATA_DATABASE`.
 */
type WorkspaceScopeStore =
  | {
      readonly mode: 'installation' | 'unfiltered'
      readonly workspaceId: null
      readonly dataDatabase: null
      readonly storagePrefix: ''
    }
  | {
      readonly mode: 'workspace'
      readonly workspaceId: string
      readonly dataDatabase: string
      readonly storagePrefix: string
    }

/** The tenant scope of the current execution: which plane (installation or workspace) a request, job or script runs in, kept in `AsyncLocalStorage`. */
export class TenantScope {
  /** Installation and maintenance plan: same values, opposite filters. */
  private static readonly plainStore = (
    mode: 'installation' | 'unfiltered',
  ): WorkspaceScopeStore => {
    return { mode, workspaceId: null, dataDatabase: null, storagePrefix: '' }
  }

  private static readonly storeOf = (
    workspace: WorkspaceScopeInput,
  ): WorkspaceScopeStore => {
    return {
      mode: 'workspace',
      workspaceId: workspace._id,
      dataDatabase: workspace.dataDatabase,
      storagePrefix: workspace.storagePrefix ?? '',
    }
  }

  /**
   * Pins the workspace for the rest of the current async context.
   *
   * `enterWith` (and not `run`) because the caller is a Fastify `onRequest` hook:
   * it returns before the handler, so a `run` callback would not cover the
   * rest of the request. Each Fastify request has its own async
   * context, so the reach is the request; it does not leak to its neighbours.
   *
   * **Condition of use, and it already failed once:** `enterWith` pins the store in the
   * **current** async context, and must run before the first `await`
   * of the hook chain. Called after an `await`, the store is born in a
   * child context and the Fastify runner resumes in the original context, without it:
   * every scoped model starts throwing "Escopo ausente". Whoever needs I/O
   * before deciding the plane does as `app/hooks/workspace/workspace.service.ts` does: an
   * `async` hook resolves, a **synchronous** hook enters.
   *
   * Outside a request (worker, job, script, test) the right thing is `runWithWorkspaceScope`
   * and siblings, which use `storage.run` and do not have that restriction.
   */
  static readonly enterWorkspaceScope = (
    workspace: WorkspaceScopeInput,
  ): void => {
    storage.enterWith(TenantScope.storeOf(workspace))
  }

  /**
   * Pins the **installation** plane for the rest of the async context.
   *
   * It is the default of a request: without the `x-workspace` header the user is in the
   * installation, and sees its data, not an environment's, nor everyone's.
   *
   * The same condition documented in `enterWorkspaceScope` holds: before the first
   * `await`.
   */
  static readonly enterInstallationScope = (): void => {
    storage.enterWith(TenantScope.plainStore('installation'))
  }

  /**
   * Runs `callback` in the **installation** plane: the scoped models filter by
   * `workspace: null`, and the data connection falls back to the installation's
   * `DB_DATA_DATABASE`.
   *
   * The `await` stays **in here** on purpose: `ScopedCollection` reads the
   * plane from `AsyncLocalStorage` when building the query, and a driver cursor only
   * executes on the first `.then()`. Returning the raw cursor, whoever would execute it
   * is the caller's `await` (already outside `run`), with the wrong scope. That is why
   * the return is always a `Promise`, even for a synchronous callback. It holds for the
   * three `run*` of this module.
   */
  static readonly runInInstallationScope = async <T>(
    callback: () => T | PromiseLike<T>,
  ): Promise<T> => {
    return storage.run(
      TenantScope.plainStore('installation'),
      async () => await callback(),
    )
  }

  /**
   * Runs `callback` seeing **the installation and all environments at once**: the
   * scoped models' filter is turned off entirely.
   *
   * Only for whoever legitimately operates the whole installation: migration, seeder,
   * extension loader, a worker sweeping a queue and the boot. **Never** to serve
   * a request: in a request the correct plane is `runInInstallationScope`, which
   * keeps filtering.
   */
  static readonly runUnfilteredAcrossWorkspaces = async <T>(
    callback: () => T | PromiseLike<T>,
  ): Promise<T> => {
    return storage.run(
      TenantScope.plainStore('unfiltered'),
      async () => await callback(),
    )
  }

  /** Runs `callback` pinned to a workspace (workers, sockets, queue jobs). */
  static readonly runWithWorkspaceScope = async <T>(
    workspace: WorkspaceScopeInput,
    callback: () => T | PromiseLike<T>,
  ): Promise<T> => {
    return storage.run(
      TenantScope.storeOf(workspace),
      async () => await callback(),
    )
  }

  /**
   * Runs `callback` in the job's plane: the environment that came in the payload, or the
   * **installation** when none came (falsy). Installation, and not
   * `unfiltered`: a job without an environment works on the installation's own data,
   * not on all environments at once. `unfiltered` is for maintenance, never
   * for writing.
   */
  static readonly runInPlane = async <T>(
    workspace: WorkspaceScopeInput | null | undefined,
    callback: () => T | PromiseLike<T>,
  ): Promise<T> => {
    if (workspace) return TenantScope.runWithWorkspaceScope(workspace, callback)
    return TenantScope.runInInstallationScope(callback)
  }

  static readonly setScopeFallbackForTests = (): void => {
    fallbackStore = TenantScope.plainStore('unfiltered')
  }

  private static readonly requireStore = (): WorkspaceScopeStore => {
    const store = storage.getStore() ?? fallbackStore

    // With no store at all the code got here through a path nobody scoped.
    // Every request opens a store (the global hook falls back to `installation` when there
    // is no header), so arriving here empty means execution outside a request:
    // a script, job or test without scope. Assuming a plane would be the default-leak
    // this module exists to prevent, so it throws.
    if (!store) {
      throw new Error(
        'Escopo ausente: a execução tocou dado escopado sem plano no contexto. ' +
          'Envolva-a em runWithWorkspaceScope() (um ambiente), ' +
          'runInInstallationScope() (dados da instalação) ou ' +
          'runUnfilteredAcrossWorkspaces() (manutenção, enxerga tudo).',
      )
    }

    return store
  }

  /**
   * Current workspace, or `null` when the execution is not inside an
   * environment, either because the scope was waived on purpose, or because the
   * request is an installation one (login, setup, `/setting/public`).
   *
   * **Does not throw**: whoever calls this is asking "which environment am I in?", and
   * "none" is a legitimate answer. Whoever is going to *touch scoped data* uses
   * `workspaceIdForScopedQuery()` below, which keeps the failure closed.
   */
  static readonly currentWorkspaceId = (): string | null => {
    return storage.getStore()?.workspaceId ?? null
  }

  /**
   * Filter `ScopedCollection` applies, or `null` to filter nothing.
   *
   * A **missing** context throws (via `requireStore`) instead of becoming "no filter":
   * that is what prevents the default-leak. `installation` returns `{ workspace: null }`:
   * a real filter, not its absence.
   */
  static readonly scopeFilter = (): { workspace: string | null } | null => {
    const store = TenantScope.requireStore()

    if (store.mode === 'unfiltered') return null

    return { workspace: store.workspaceId }
  }

  static readonly workspaceStampForWrite = (): WorkspaceWriteStamp => {
    const store = TenantScope.requireStore()

    if (store.mode === 'unfiltered') return { enforced: false }
    if (store.mode === 'installation') {
      return { enforced: true, workspaceId: null }
    }

    return { enforced: true, workspaceId: store.workspaceId }
  }

  /**
   * Current scope in serializable form, or `null` when the execution **is not
   * inside an environment**, that is, in the installation or in maintenance.
   *
   * It exists to enqueue a job: whoever enqueues runs inside the request and knows the
   * plane; whoever processes runs later, outside it, and must receive the plane along.
   * The `null` here is the installation plane, and the worker must treat it as such.
   *
   * A **missing** context throws (via `requireStore`). Before it did not throw, and an
   * enqueue fired from a path nobody scoped silently became "installation"
   * instead of flagging the defect.
   */
  static readonly currentWorkspaceScope = (): WorkspaceScopeInput | null => {
    const store = TenantScope.requireStore()

    if (!store.workspaceId || !store.dataDatabase) return null

    return {
      _id: store.workspaceId,
      dataDatabase: store.dataDatabase,
      storagePrefix: store.storagePrefix,
    }
  }

  /**
   * Name of the plane to compose a Socket.IO room.
   *
   * It exists to be the **single source**: whoever joins the room (`socket-auth`) and whoever
   * emits (notification, CSV import, table import) must build the same
   * string, and each one building its own was exactly the defect: the installation
   * became the string `"null"` on one side and `""` on the other, and nobody received anything.
   */
  static readonly planeKey = (
    workspaceId: string | null | undefined,
  ): string => {
    return workspaceId || INSTALLATION_PLANE_KEY
  }

  /**
   * Every socket of the user, whatever the plane and the namespace: what
   * logout and the account switch target with `disconnectSockets()`
   * (`backend-fastify.md` §13 item 1).
   */
  static readonly userRoom = (userId: string): string => {
    return `user:${userId}`
  }

  /** The user's personal room inside a plane. */
  static readonly userPlaneRoom = (
    userId: string,
    workspaceId: string | null | undefined,
  ): string => {
    return `user:${userId}:w:${TenantScope.planeKey(workspaceId)}`
  }

  /** Progress room of a queue job (CSV import, spreadsheet import, file batch). */
  static readonly jobRoom = (
    workspaceId: string | null | undefined,
    jobId: string,
  ): string => {
    return `job:${TenantScope.planeKey(workspaceId)}:${jobId}`
  }

  /**
   * Database of the current workspace's dynamic collections, or `null` to fall back
   * to the installation's `DB_DATA_DATABASE`.
   */
  static readonly currentDataDatabase = (): string | null => {
    return TenantScope.requireStore().dataDatabase
  }

  /**
   * Prefix of the current workspace's file keys (`''` in `default`).
   *
   * The prefix enters the `filename` itself at the moment it is generated; and the
   * `filename` **is** the key, both on disk and on S3. That way the public URL, the
   * local path, the download hook and the migration between drivers keep
   * working without knowing workspaces exist.
   *
   * Without it two customers would collide: the file name is a random number of
   * up to 8 digits, with no uniqueness check at all; a collision overwrites.
   */
  static readonly currentStoragePrefix = (): string => {
    return TenantScope.requireStore().storagePrefix
  }
}

/** What the scope needs to know about a workspace. */
export type WorkspaceScopeInput = {
  readonly _id: string
  readonly dataDatabase: string
  readonly storagePrefix?: string
}

const storage = new AsyncLocalStorage<WorkspaceScopeStore>()

/**
 * Background plane for execution **outside** a request, turned on only by the e2e
 * suite setup (`tests/setup.e2e.ts`).
 *
 * What runs in a spec outside `supertest` is fixture and cleanup, maintenance
 * code, the same role as migration and seeder, and that is why the mode is
 * `unfiltered`. Inside the request the `AsyncLocalStorage` store exists and takes
 * precedence, so the tests' HTTP path keeps exercising the real plane
 * the global hook pins.
 *
 * It is not `enterWith`: the ALS store does not survive the return of a `beforeEach`
 * (see the note in `enterWorkspaceScope`), and Vitest offers no hook that
 * wraps the whole file. A module variable does not have that restriction.
 *
 * Production never calls this; the `requireStore()` guard stays closed.
 */
let fallbackStore: WorkspaceScopeStore | null = null

/**
 * The environment of a write, and **whose choice it is**.
 *
 * `enforced: true` is the plane of a request (`workspace` or `installation`): the
 * environment comes from the context and the input document has no say. It is the
 * difference between stamping and accepting: while the stamp only happened when the
 * document did not carry `workspace`, whoever controlled the payload chose the target
 * environment — `workspace` is a declared field of every scoped model, so
 * `strict` let it through — and wrote inside another customer's plane.
 *
 * `enforced: false` is maintenance (`unfiltered`): migration, seeder, loader and
 * provisioning operate the whole installation and need to write to a plane that
 * is not the "current" one — there is none. Only there does the document decide, and the
 * choice is visible on the line that opened `runUnfilteredAcrossWorkspaces`.
 */
export type WorkspaceWriteStamp =
  { enforced: true; workspaceId: string | null } | { enforced: false }

/** Key of the installation plane in a socket room name. */
export const INSTALLATION_PLANE_KEY = 'installation'
