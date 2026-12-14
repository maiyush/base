import {
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
  AUDIT_ACTION_TOGGLED_BY,
  Json,
} from '@lowcodejs/shared'
import type { JsonObject, ValueOf } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { RowRepository } from '#repositories/row/row.repository'
import type { RowAudit } from '#repositories/row/row.repository'
import { Database } from '#repositories/shared/database'
import { TableRepository } from '#repositories/table/table.repository'
import LoggerService from '#services/logger/logger.service'
import LoggerRowAuditService from '#services/logger-row-audit/logger-row-audit.service'
import SettingService from '#services/setting/setting.service'

import { LoggerHookContract } from './logger.contract'

type LoggerAction = ValueOf<typeof LOGGER_ACTION_TYPE>

const ACTION_MAP: Readonly<Record<string, LoggerAction>> = {
  GET: LOGGER_ACTION_TYPE.VIEW,
  POST: LOGGER_ACTION_TYPE.CREATE,
  PUT: LOGGER_ACTION_TYPE.UPDATE,
  PATCH: LOGGER_ACTION_TYPE.UPDATE,
  DELETE: LOGGER_ACTION_TYPE.DELETE,
}

/**
 * The action by `METHOD route-pattern`, when the HTTP method lies about what
 * happened. It beats `ACTION_MAP`.
 *
 * - archiving an environment: `PATCH /workspaces/:_id/archive` cascades to the
 *   memberships and the history keeps ARCHIVE, as before 6.38, when the
 *   route was `DELETE /workspaces/:_id`.
 */
const ACTION_OVERRIDE: Readonly<Record<string, LoggerAction>> = {
  'PATCH /workspaces/:_id/archive': LOGGER_ACTION_TYPE.ARCHIVE,
  // Sending a new version swaps the row's file: an edit of the row, not a
  // creation ("Criação" showed up in the Documents version history).
  'POST /tables/:slug/rows/:_id/files/:fieldId/versions':
    LOGGER_ACTION_TYPE.UPDATE,
}

/**
 * Routes whose object is the row (`:_id`), though they carry `:fieldId`: the
 * `fieldId` wins in the priority of `resolveObjectId`, and the row history
 * (`GET /rows/:_id/history`) did not find the version swap.
 */
const OBJECT_ID_BY_ROW: ReadonlySet<string> = new Set([
  'POST /tables/:slug/rows/:_id/files/:fieldId/versions',
  'POST /tables/:slug/rows/:_id/files/:fieldId/versions/:versionId/restore',
])

/**
 * The action by the last segment of the write route (`/menu/bulk-archive`...).
 * `trash` and `restore` stay for the extension routes that still use them.
 */
const ACTION_BY_LAST_SEGMENT: Readonly<Record<string, LoggerAction>> = {
  archive: LOGGER_ACTION_TYPE.TRASH,
  'bulk-archive': LOGGER_ACTION_TYPE.TRASH,
  unarchive: LOGGER_ACTION_TYPE.RESTORE,
  'bulk-unarchive': LOGGER_ACTION_TYPE.RESTORE,
  trash: LOGGER_ACTION_TYPE.TRASH,
  'bulk-trash': LOGGER_ACTION_TYPE.TRASH,
  restore: LOGGER_ACTION_TYPE.RESTORE,
  'bulk-restore': LOGGER_ACTION_TYPE.RESTORE,
}

/**
 * How many ids of a batch operation go into `object_id`. The rest becomes
 * `+N`: the whole list is already in `content.body.ids` when the route allows it.
 */
const BULK_OBJECT_ID_LIMIT = 20

/**
 * What stays in place of the value of a field outside the allowlist. The key
 * remains: the log keeps saying **which** fields the request brought, which is
 * half the value of an audit trail, without carrying the value of any.
 *
 * `services/logger/logger.service.ts` repeats this literal on purpose: it is the
 * second barrier, and `app/` does not import from `app/hooks/`.
 */
const REDACTED = '[redacted]'

/**
 * Routes that do not become a history entry, by `METHOD route-pattern`.
 * Before, the decision was the client's: any request with `X-Skip-Log` left the
 * audit -- a DELETE included. What decides now is the matched route.
 *
 * - reorder: dragging a card on the kanban only rewrites the position.
 * - batch send status: polling every few seconds.
 * - the Settings test connection (S3/SMTP): it is a diagnosis, it changes nothing.
 *   It came out as "Criacao / Configuracao / ID test-connection".
 */
const NOT_AUDITED: ReadonlySet<string> = new Set([
  'POST /setting/test-connection',
  'PATCH /tables/:slug/rows/reorder',
  'GET /tables/:slug/rows/imports/files/:batchId',
  'GET /tables/:slug/rows/imports/csv/:jobId',
  // "Testar conexão" stores nothing: it is not an action on the configuration.
  'POST /setting/test-storage',
  'POST /setting/test-email',
  // A favorite is a personal mark of the reader: it does not change the row,
  // and showed up in its history as "Edição".
  'PUT /tables/:slug/rows/:_id/favorite',
])

/**
 * What of each request body may go to `logger.content.body`,
 * keyed by the Fastify route pattern (`request.routeOptions.url`).
 *
 * The hook stored the whole JSON body: `POST /users` and `PATCH /users/:_id`
 * carried `password`, `PUT /profile` carried `currentPassword`/`newPassword` and
 * `PUT /setting` and `PUT /setup/step/*` carried `STORAGE_SECRET_KEY`,
 * `EMAIL_PROVIDER_PASSWORD`, `LLM_API_KEY` and `MCP_SERVER_TOKEN`. The `logs`
 * collection has a reading screen for any ADMINISTRATOR.
 *
 * **Allowlist, never denylist**: a route missing from here stores no value at all, and
 * a new field on a listed route is born out of it. A denylist would have the
 * opposite defect — the secret field nobody remembered to list is born exposed.
 *
 * The row route does not go in on purpose: its body is the map of fields the
 * user configured on the table, and one of them may be of the `PASSWORD` format.
 */
const BODY_ALLOWLIST: Readonly<Record<string, readonly string[]>> = {
  // Batch operations: the target ids are what identifies the object (the route does not
  // have `:_id`). On a row only `ids` — the rest of the body is a map of fields.
  '/users/bulk-archive': ['ids'],
  '/users/bulk-unarchive': ['ids'],
  '/users/bulk-delete': ['ids'],
  '/users/bulk-update': ['ids'],
  '/user-group/bulk-archive': ['ids'],
  '/user-group/bulk-unarchive': ['ids'],
  '/user-group/bulk-delete': ['ids'],
  '/menu/bulk-archive': ['ids'],
  '/menu/bulk-unarchive': ['ids'],
  '/menu/bulk-delete': ['ids'],
  '/tables/bulk-archive': ['ids'],
  '/tables/bulk-unarchive': ['ids'],
  '/tables/:slug/rows/bulk-archive': ['ids'],
  '/tables/:slug/rows/bulk-unarchive': ['ids'],
  '/tables/:slug/rows/bulk-delete': ['ids'],
  '/tables/:slug/rows/bulk-update': ['ids'],
  '/tables/:slug/rows/bulk-move-list': ['ids'],

  '/users': ['name', 'email', 'group', 'groups'],
  '/users/:_id': ['name', 'email', 'group', 'groups', 'status'],
  '/profile': ['name', 'email', 'notificationsEnabled'],

  // An authorization change. It is what the audit trail exists to
  // answer: who granted which capability, and when. Redacting this
  // would blind precisely the escalation path.
  '/user-group': ['name', 'description', 'permissions', 'encompasses'],
  '/user-group/:_id': ['name', 'description', 'permissions', 'encompasses'],
  '/tables': ['name', 'slug', 'description', 'permissions', 'members'],
  '/tables/:slug': ['name', 'slug', 'description', 'permissions', 'members'],
  '/extensions/:_id/toggle': ['enabled'],
  '/extensions/:_id/table-scope': ['mode', 'tableIds'],
  '/workspaces/:_id/members/:userId': ['groups'],

  // Configuration without a secret nor markup.
  '/menu': ['name', 'slug', 'type', 'order', 'visibility'],
  '/menu/:_id': ['name', 'slug', 'type', 'order', 'visibility'],
  '/tables/:slug/fields': ['name', 'slug', 'type', 'permissions', 'locked'],
  '/tables/:slug/fields/:_id': [
    'name',
    'slug',
    'type',
    'permissions',
    'locked',
  ],
  '/workspaces': ['name', 'slug'],
  '/workspaces/:_id': ['name', 'slug'],
}

/**
 * What deliberately does **not** go into any allowlist, and why:
 *
 *   table `methods` and `_schema`: the first is code executed on the
 *     server, the second is a configuration blob. The key in the log already says they
 *     changed; the value does not fit here.
 *   menu `html` and `url`: they are the stored XSS vector and the
 *     `javascript:` scheme. Keeping the payload in the log only changes where it lives.
 *   row body (`/tables/:slug/rows*`): the body is the map of fields the
 *     user configured, and a field may be of the PASSWORD format.
 *   `/setting` and `/setup/step/*`: they are where the secrets live.
 */

/**
 * Each log object on a single line: by which route it is recognized (`match`) and
 * whether a mere VIEW of it enters the history (`viewLoggable`).
 *
 * TOTAL map over `LOGGER_OBJECT_TYPE` -- they were two loose lists (an array
 * of 12 and a `Set<string>` of 9 over 16 variants) that nothing forced to
 * agree. A new object does not compile without deciding both sides.
 *
 * `match`: pieces of the route pattern that recognize the object; `null` = an object
 * without its own HTTP route (its log is born elsewhere).
 *
 * ORDER MATTERS: `resolveObject` walks the keys in the order in which they are
 * written, and stops at the first that matches. A nested route like
 * `/tables/:slug/rows/:id/groups/:groupSlug` needs to hit GROUP_ROW before
 * ROW or TABLE -- that is why the nested ones come first.
 *
 * `viewLoggable`: a view is the opening of **one item**. The two left
 * out have their own reason, and not a matter of taste:
 *
 *   `TABLE`:   `GET /tables/:slug` opens the table's **listing screen**.
 *   `STORAGE`: `GET /storage/:id` serves a **binary**, so each avatar or
 *              attachment of a listing would become a row.
 *
 * The rest (`SETTING`, `SETUP`, `PERMISSION`, `PROFILE`, `AI_TOOL`) has no
 * item route, and would already fall into `isItemOpen`.
 */
const LOGGER_OBJECT = {
  // ── Nested (most specific first) ──
  // By the whole pattern, and not by `/groups`: the substring caught the group
  // subfield (`/groups/:groupSlug/fields`) and `/workspaces/:_id/groups` as
  // GROUP_ROW, and GROUP_FIELD was never stored.
  GROUP_FIELD: {
    object: LOGGER_OBJECT_TYPE.GROUP_FIELD,
    match: ['/groups/:groupSlug/fields'],
    viewLoggable: true,
  },
  GROUP_ROW: {
    object: LOGGER_OBJECT_TYPE.GROUP_ROW,
    match: ['/rows/:rowId/groups'],
    viewLoggable: true,
  },
  FIELD: {
    object: LOGGER_OBJECT_TYPE.FIELD,
    match: ['/fields'],
    viewLoggable: true,
  },
  ROW: {
    object: LOGGER_OBJECT_TYPE.ROW,
    match: ['/rows'],
    viewLoggable: true,
  },

  // ── Top-level ──
  TABLE: {
    object: LOGGER_OBJECT_TYPE.TABLE,
    match: ['/tables'],
    viewLoggable: false,
  },
  USER: {
    object: LOGGER_OBJECT_TYPE.USER,
    match: ['/users'],
    viewLoggable: true,
  },
  USER_GROUP: {
    object: LOGGER_OBJECT_TYPE.USER_GROUP,
    match: ['/user-group'],
    viewLoggable: true,
  },
  MENU: {
    object: LOGGER_OBJECT_TYPE.MENU,
    match: ['/menu'],
    viewLoggable: true,
  },
  EXTENSION: {
    object: LOGGER_OBJECT_TYPE.EXTENSION,
    match: ['/extensions'],
    viewLoggable: true,
  },
  PAGE: {
    object: LOGGER_OBJECT_TYPE.PAGE,
    match: ['/pages'],
    viewLoggable: true,
  },
  PERMISSION: {
    object: LOGGER_OBJECT_TYPE.PERMISSION,
    match: ['/permissions'],
    viewLoggable: false,
  },
  PROFILE: {
    object: LOGGER_OBJECT_TYPE.PROFILE,
    match: ['/profile'],
    viewLoggable: false,
  },
  SETTING: {
    object: LOGGER_OBJECT_TYPE.SETTING,
    match: ['/setting'],
    viewLoggable: false,
  },
  SETUP: {
    object: LOGGER_OBJECT_TYPE.SETUP,
    match: ['/setup'],
    viewLoggable: false,
  },
  STORAGE: {
    object: LOGGER_OBJECT_TYPE.STORAGE,
    match: ['/storage', '/files'],
    viewLoggable: false,
  },
  WORKSPACE: {
    object: LOGGER_OBJECT_TYPE.WORKSPACE,
    match: ['/workspaces'],
    viewLoggable: false,
  },

  // ── Without its own route ──
  AI_TOOL: {
    object: LOGGER_OBJECT_TYPE.AI_TOOL,
    match: null,
    viewLoggable: false,
  },
} as const satisfies {
  [K in ValueOf<typeof LOGGER_OBJECT_TYPE>]: {
    object: K
    match: readonly string[] | null
    viewLoggable: boolean
  }
}

@Service()
export default class LoggerHookService implements LoggerHookContract {
  constructor(
    private readonly logger: LoggerService,
    private readonly rowAudit: LoggerRowAuditService,
    private readonly setting: SettingService,
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
  ) {}

  /**
   * Request body, query and params into the JSON vocabulary. `Logger.content`
   * is a `JsonObject`, so that is the shape the log expects -- the core's
   * `Json.objectFrom` is the single entry door for what arrives untyped, and returns `{}`
   * for what is not an object.
   */
  private asRecord(value: unknown): JsonObject {
    return Json.objectFrom(value) ?? {}
  }

  /**
   * Only the fields the route declared in `BODY_ALLOWLIST` keep the value. The
   * rest becomes `REDACTED` — including every field of a route that does not even appear
   * in the map. The key survives; the value does not.
   */
  private redactBody(routePattern: string, body: JsonObject): JsonObject {
    let allowed = BODY_ALLOWLIST[routePattern] ?? []
    // A bulk operation: the ids are what identifies what was affected.
    if (routePattern.includes('/bulk-')) allowed = [...allowed, 'ids']
    const result: JsonObject = {}

    for (const key of Object.keys(body)) {
      if (allowed.includes(key)) result[key] = body[key]
      else result[key] = REDACTED
    }

    return result
  }

  /**
   * Segments that are NOT IDs, used by fallbackIdFromUrl
   * to ignore static parts of the URL.
   */
  private readonly NON_ID_SEGMENTS: ReadonlySet<string> = new Set([
    'users',
    'tables',
    'rows',
    'fields',
    'groups',
    'menu',
    'extensions',
    'pages',
    'permissions',
    'profile',
    'setting',
    'setup',
    'storage',
    'user-group',
    'workspaces',
    'members',
    'files',
    'complete',
    'parts',
    'changes',
    'download',
    'import',
    'export',
    'default',
    'authentication',
    'tools',
    // static sub-routes
    'paginated',
    'exports',
    'csv',
    'archive',
    'bulk-archive',
    'bulk-delete',
    'bulk-restore',
    'bulk-trash',
    'bulk-unarchive',
    'empty-trash',
    'purge',
    'restore',
    'trash',
    'unarchive',
    'reorder',
    'migration',
    'start',
    'cleanup',
    'commit',
    'imports',
    'status',
    'active',
    'toggle',
    'table-scope',
    'category',
    'evaluation',
    'forum',
    'messages',
    'mention-read',
    'reaction',
    'sign-in',
    'sign-up',
    'sign-out',
    'refresh-token',
    'magic-link',
    'recovery',
    'request-code',
    'validate-code',
    'update-password',
    'health-check',
    'step',
    'admin',
    'email',
    'logos',
    'name',
    'paging',
    'upload',
    'test-connection',
    'clone-table',
    'export-table',
    'import-table',
  ])

  private resolveObject(
    route: string,
  ): ValueOf<typeof LOGGER_OBJECT_TYPE> | null {
    if (!route) return null

    for (const { match, object } of Object.values(LOGGER_OBJECT)) {
      if (match?.some((prefix) => route.includes(prefix))) return object
    }

    return null
  }

  private resolveAction(method: string, routePattern: string): LoggerAction {
    const upper = method.toUpperCase()
    const override = ACTION_OVERRIDE[`${upper} ${routePattern}`]
    if (override) return override
    // Trash and restore are PATCH, and the history showed them as
    // "Edicao" with the list of ids. The last segment of the route says what it was.
    // Only PATCH: `POST .../imports/files/archive` sends a .zip, it does not archive.
    if (upper === 'PATCH') {
      const last = routePattern.split('/').filter(Boolean).at(-1) ?? ''
      const bySegment = ACTION_BY_LAST_SEGMENT[last]
      if (bySegment) return bySegment
    }
    return ACTION_MAP[upper] ?? LOGGER_ACTION_TYPE.VIEW
  }

  /**
   * Priority of params named by Fastify (e.g.: :rowId, :fieldId, :_id).
   */
  /** The row `:_id` of a route in `OBJECT_ID_BY_ROW`; `null` elsewhere. */
  private rowObjectId(route: string, params: unknown): string | null {
    if (!OBJECT_ID_BY_ROW.has(route)) return null
    return this.resolveObjectId({ _id: this.asRecord(params)._id })
  }

  private resolveObjectId(params: unknown = {}): string | null {
    const record = this.asRecord(params)
    const priority = [
      'itemId',
      'messageId',
      'importId',
      'fieldId',
      'rowId',
      // Import jobs and batch sending: `POST /tables/imports/:importId/
      // commit` stored "commit" (the URL fallback) as the id.
      'batchId',
      'jobId',
      '_id',
      'id',
      'slug',
      'groupSlug', // menos prioritário: é slug de grupo, não de objeto principal
    ]

    for (const key of priority) {
      const value = record[key]
      if (typeof value === 'string' && value) return value
    }

    return null
  }

  /**
   * A batch operation: the route has no id, the targets come in `ids` in the body.
   * Stores up to `BULK_OBJECT_ID_LIMIT` of them separated by commas, and `+N` for
   * what went over the limit.
   */
  private resolveBulkObjectId(body: unknown): string | null {
    const ids = this.asRecord(body).ids
    if (!Array.isArray(ids)) return null

    const valid = ids.filter(
      (id): id is string => typeof id === 'string' && id.length > 0,
    )
    if (valid.length === 0) return null

    const head = valid.slice(0, BULK_OBJECT_ID_LIMIT)
    const rest = valid.length - head.length
    if (rest > 0) head.push('+'.concat(String(rest)))

    return head.join(',')
  }

  /**
   * Fallback: sweeps the URL backwards and returns
   * the first segment that looks like an ID (is not in this.NON_ID_SEGMENTS).
   */
  private fallbackIdFromUrl(url: string): string | null {
    // Removes the query string before processing
    const [path = ''] = url.split('?')
    const parts = path.split('/').filter(Boolean).reverse()

    for (const part of parts) {
      if (!this.NON_ID_SEGMENTS.has(part)) return part
    }

    return null
  }

  /**
   * Opening of an item: the route pattern ends in a parameter. It is what separates
   * `/rows/:_id` from `/rows/paginated` and `/rows/exports/csv`, which hit the same
   * ROW object.
   */
  private isItemOpen(routePattern: string): boolean {
    const [pattern = ''] = routePattern.split('?')
    const last = pattern.split('/').filter(Boolean).pop()
    return Boolean(last?.startsWith(':'))
  }

  /**
   * The row referenced by the log, through the facade's store: it is what knows in
   * which database the table lives. Only the four audit fields.
   */
  private async readRow(slug: string, id: string): Promise<RowAudit | null> {
    const table = await this.tables.detailBySlug(slug)
    if (!table) return null
    return this.rows.findAudit(table, id)
  }

  /**
   * Fastify fires `onResponse` on the socket 'finish', which may be an
   * async context distinct from `onRequest`'s; the ALS scope did not
   * necessarily survive until here. It re-anchors through the `request` itself, which
   * carries the resolved workspace.
   *
   * Without a workspace the action is an instance one (login, setup). It **keeps being
   * stored**, with a null `workspace`: losing the authentication trail would be worse
   * than it not showing up in an environment's history.
   */
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    await this.inScope(request, () => this.record(request, response))
  }

  private inScope(
    request: FastifyRequest,
    callback: () => Promise<void>,
  ): Promise<void> {
    if (!request.workspace) return TenantScope.runInInstallationScope(callback)
    return TenantScope.runWithWorkspaceScope(request.workspace, callback)
  }

  /**
   * The DELETE `preHandler`: the ROW audit is read **before** the handler.
   * In `onResponse` the row is already gone, and the deletion log came out without `creator`.
   */
  async prefetch(request: FastifyRequest): Promise<void> {
    try {
      if (request.method.toUpperCase() !== 'DELETE') return

      const object = this.resolveObject(request.routeOptions?.url ?? '')
      if (object !== LOGGER_OBJECT_TYPE.ROW) return

      await this.inScope(request, async () => {
        request.auditTarget = await this.rowAudit.resolve({
          systemDb: Database.systemDb(),
          readRow: (slug, id) => this.readRow(slug, id),
          object,
          objectId: this.resolveObjectId(request.params),
          url: request.url,
        })
      })
    } catch (err) {
      logger.error({ err }, '[Logger Hook] Failed to prefetch audit:')
    }
  }

  /**
   * The `preSerialization` of a successful POST: keeps the identifier of the created
   * object. The creation route does not have the id in the params, and the CREATE log came out
   * with a null `object_id`. A table is identified by the `slug`, as in its
   * routes; the rest, by the `_id`.
   */
  async capture(request: FastifyRequest, payload: unknown): Promise<unknown> {
    if (request.method.toUpperCase() !== 'POST') return payload
    // A shallow read on purpose: converting the whole body would cost on every
    // POST response.
    if (typeof payload !== 'object' || payload === null) return payload

    const isTable =
      this.resolveObject(request.routeOptions?.url ?? '') ===
      LOGGER_OBJECT_TYPE.TABLE

    let id: unknown = null
    if ('_id' in payload) id = payload._id
    if (isTable && 'slug' in payload) id = payload.slug

    if (typeof id === 'string' && id) request.auditCreatedId = id

    return payload
  }

  private async record(
    request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void> {
    try {
      // Uses the route pattern (e.g.: /tables/:slug/rows/:_id) to resolve the object
      // and the real URL to resolve the object_id via fallback.
      const routePattern = request.routeOptions?.url ?? request.url

      const method = request.method.toUpperCase()
      // A DELETE with a body goes in: `bulk-delete` carries the ids in it.
      const hasDeleteBody =
        method === 'DELETE' &&
        request.body !== undefined &&
        request.body !== null
      const hasBodyMethod =
        ['POST', 'PUT', 'PATCH'].includes(method) || hasDeleteBody
      const isJson =
        request.headers['content-type']?.includes('application/json')

      let body: JsonObject | null = null

      if (hasBodyMethod) {
        if (isJson) {
          // `asRecord` is already the check the schema did here: "it is an
          // object, and the keys are text".
          body = this.redactBody(routePattern, this.asRecord(request.body))
        } else {
          body = { raw: '[Non-JSON payload]' }
        }
      }

      const query = this.asRecord(request.query)
      const routeParams = this.asRecord(request.params)
      const hasQuery = Object.keys(query).length > 0
      const hasParams = Object.keys(routeParams).length > 0

      const contentParts: JsonObject = {}
      if (body) contentParts.body = body
      if (hasQuery) contentParts.query = query
      if (hasParams) contentParts.params = routeParams
      let content: JsonObject | null = null
      if (Object.keys(contentParts).length > 0) content = contentParts

      const action = this.resolveAction(method, routePattern)
      const object = this.resolveObject(routePattern)
      const objectId =
        request.auditCreatedId ??
        this.rowObjectId(`${method} ${routePattern}`, request.params) ??
        this.resolveObjectId(request.params) ??
        this.resolveBulkObjectId(request.body) ??
        this.fallbackIdFromUrl(request.url)
      const userId = response.request.actor?.id ?? null

      // A refused write did not happen: the 404/422 goes to the error
      // history, not to the trail of performed actions.
      if (response.statusCode >= 400) return

      // Does not log routes that map to no known object
      if (!object) return

      // Does not log requests without an authenticated user (SSR, public endpoints,
      // healthchecks). Without identity the log becomes noise ("Anônimo") and pollutes the history.
      if (!userId) return

      // A view is the opening of an item. Listing and pagination stay out:
      // loading a page fires several requests in parallel (menus,
      // extensions, settings) that would each become a log.
      if (action === LOGGER_ACTION_TYPE.VIEW) {
        if (!LOGGER_OBJECT[object].viewLoggable) return
        if (!this.isItemOpen(routePattern)) return
      }

      if (NOT_AUDITED.has(`${method} ${routePattern}`)) return

      // MASTER chooses in `/settings` which actions enter the history.
      // A variant without its own key (ARCHIVE) follows that of the origin action.
      const enabled = await this.setting.auditActions()
      const toggle = AUDIT_ACTION_TOGGLED_BY[action] ?? action
      if (!enabled.includes(toggle)) return

      // Resolves creator/updater/createdAt/updatedAt of the referenced record
      // (object_id), reading the fields already stored on the ROW itself. Objects that are not
      // ROW return all null.
      const audit =
        request.auditTarget ??
        (await this.rowAudit.resolve({
          systemDb: Database.systemDb(),
          readRow: (slug, id) => this.readRow(slug, id),
          object,
          objectId,
          url: request.url,
        }))

      await this.logger.record({
        action,
        url: request.url,
        user: userId,
        content,
        object,
        object_id: objectId,
        creator: audit.creator?.toString() ?? null,
        updater: audit.updater?.toString() ?? null,
        objectCreatedAt: audit.objectCreatedAt ?? null,
        objectUpdatedAt: audit.objectUpdatedAt ?? null,
      })
    } catch (err) {
      // Never let the log hook bring down the request
      logger.error({ err }, '[Logger Hook] Failed to create log entry:')
    }
  }
}
