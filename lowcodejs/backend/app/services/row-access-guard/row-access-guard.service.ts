import {
  left,
  right,
  ROW_ACCESS_REFUSAL,
  EXTENSION_TABLE_SCOPE_MODE,
  PLUGIN_KIND,
  UserRoles,
  RowValues,
  Json,
  TableOwnership,
} from '@lowcodejs/shared'
import type {
  Either,
  JWTPayload,
  Row,
  Table,
  QueryFilter,
  RowGuardSettings,
  RowNotFound,
  RowPayload,
  RowWriteRestricted,
  Extension,
  QueryValue,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { DocumentedValidator } from '#core/openapi/types'
import type HTTPException from '#exceptions/http.exception'
import { ObjectIds } from '#repositories/shared/object-id'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import FolderAccessService from '#services/folder-access/folder-access.service'
import type {
  FolderAction,
  FolderRules,
} from '#services/folder-access/folder-access.service'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import RowService from '#services/row/row.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

/**
 * What the table has in guards: the ones that can be evaluated, and the configured ones that
 * **vanished**. The second list cannot be silent -- a disabled extension
 * erased the ACL of a protected table without any symptom.
 */
type GuardResolution = {
  active: Array<{ guard: RowAccessGuard; settings: RowGuardSettings }>
  unavailable: string[]
}

/**
 * Row Access Guard: Contract v3 (group-keyed)
 *
 * INVARIANTS (do not change without coordinating with RowAccessGuardService):
 *
 * 1. PRIVILEGED GLOBAL BYPASS: privileged users (group closure contains
 *    MASTER or ADMINISTRATOR) skip ALL guards. Decision made in the service
 *    through `ctx.isPrivileged`. Guard implementers may assume that
 *    `ctx.isPrivileged` will NEVER be true here.
 *
 * 2. CATEGORY:
 *    - 'restrictive': adds AND to the queries, may emit 'deny'
 *    - 'permissive':  adds OR (bypass), may emit 'allow'
 *
 * 3. canRead/canWrite: composition semantics:
 *    allow > deny > abstain (default-allow if only abstain).
 *
 * 4. adjustListQuery returns a FRAGMENT ({} = "nothing to contribute").
 *    The service composes through $and (restrictive) and $or (permissive).
 *
 * 5. sanitizeWritePayload is ONLY called for restrictive guards.
 *    Permissive ones must return the identity payload if called.
 *
 * 6. ALL synchronous methods receive `ctx: GuardEvalContext`; the caller
 *    (use-case) already resolved groups and privilege before calling the service.
 *    Guards do NOT resolve groups internally.
 */
export type GuardAccessDecision = 'allow' | 'deny' | 'abstain'

export type GuardWriteDecision =
  | { decision: 'allow' }
  | { decision: 'deny'; reason: string }
  | { decision: 'abstain' }

export type GuardCategory = 'restrictive' | 'permissive'

export type GuardBindResult = { wasCreated: boolean }

/**
 * Guard evaluation context. Built by the use-case before calling
 * RowAccessGuardService: the service passes the ctx directly to each guard.
 *
 * - `user`: raw JWT payload (may be undefined for visitors/unauthenticated).
 * - `userId`: shortcut for `user?.sub` (string or undefined).
 * - `groupIds`: transitive closure of all user groups, resolved by
 *   UserGroupService. Empty for visitors.
 * - `isPrivileged`: true if some group of the closure has slug MASTER or ADMINISTRATOR.
 *   When true, the service applies the global bypass before consulting guards.
 */
export type GuardEvalContext = {
  readonly user: JWTPayload | undefined
  readonly userId: string | undefined
  readonly groupIds: ReadonlySet<string>
  readonly isPrivileged: boolean
}

export type RowAccessGuard = {
  /** ex: "core:row-access" */
  pluginKey: string

  /** Define composition semantics: restrictive = AND/deny, permissive = OR/allow */
  category: GuardCategory

  /** If false, tableScope mode="all" is forbidden for this plugin. */
  supportsScopeAll: boolean

  /** Optional settings schema. Serves the config route documentation. */
  settingsSchema?: DocumentedValidator

  /**
   * Checks and normalizes settings **before** writing, returning the error
   * messages in the Left. It exists so that whoever configures the plugin does not need to
   * import its validator: that was how `bulk-configure-table-settings`
   * ended up importing the concrete guard class and the schema, from the core into
   * `app/extensions/`.
   *
   * Absent means "accepts as it came".
   */
  checkSettings?(settings: RowGuardSettings): Either<string[], RowGuardSettings>

  /**
   * Optional default settings. When present, configure-table-scope
   * passes these defaults to onTableBound instead of {}, and avoids a
   * validation error on guards that require settings.
   */
  defaultSettings?: RowGuardSettings

  /** Runs when the plugin is bound to a table. May fail (Either.left). */
  onTableBound(
    t: Translate,
    table: Table,
    settings: RowGuardSettings,
  ): Promise<Either<HTTPException, GuardBindResult>>

  /** Runs when the plugin is unbound. Optional. */
  onTableUnbound?(table: Table, settings: RowGuardSettings): Promise<void>

  /**
   * Returns a query FRAGMENT in the `QueryFilter` grammar. The service composes.
   * Returning {} means "nothing to contribute" (filtered in permissive to avoid match-all).
   *
   * The fragment runs on the installation data tables database — Mongo or
   * Postgres. On Postgres the translator covers `$eq/$ne/$in/$nin/$gt/$gte/$lt/
   * $lte/$regex(+$options i)/$not/$exists/$and/$or/$nor` and a group field
   * path (`grupo.campo`); the rest (`$elemMatch`, `$all`, `$size`, `$where`,
   * `$expr`, regex with another flag) answers 501 `PG_UNSUPPORTED_OPERATOR`.
   * A guard that needs more than that is not portable between the drivers.
   */
  adjustListQuery(
    query: QueryFilter,
    ctx: GuardEvalContext,
    table: Table,
    settings: RowGuardSettings,
  ): QueryFilter

  /** Decides whether the user can read a specific row. Tri-state. */
  canRead(
    row: Row,
    ctx: GuardEvalContext,
    table: Table,
    settings: RowGuardSettings,
  ): GuardAccessDecision

  /** Decides whether the user can write (create/update/delete). Tri-state. */
  canWrite(
    row: Row | null,
    ctx: GuardEvalContext,
    table: Table,
    payload: RowPayload | null,
    operation: 'create' | 'update' | 'delete',
    settings: RowGuardSettings,
  ): GuardWriteDecision

  /**
   * Adjusts the payload before saving.
   * Only restrictive ones sanitize. Permissive ones must return the identity payload if called.
   */
  sanitizeWritePayload(
    payload: RowPayload,
    ctx: GuardEvalContext,
    table: Table,
    operation: 'create' | 'update',
    currentRow: Row | null,
    settings: RowGuardSettings,
  ): RowPayload
}

export type RowWriteOperation = 'create' | 'update' | 'delete'

/**
 * Contract of the service that composes the active row-access guards on a table.
 * The row use-cases (create/update/delete/paginated/show/bulk-*) inject this
 * contract; the di-registry resolves it to the real implementation, and the tests
 * use the permissive in-memory one.
 */
@Service()
export default class RowAccessGuardService {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly rowService: RowService,
    private readonly extensionState: ExtensionStateService,
    private readonly users: UserRepository,
    private readonly forumChannel: ForumChannelService,
    private readonly folderAccess: FolderAccessService,
  ) {}
  // ── Compositions over the primitives ───────────────────────────────────────
  //
  // The methods below only combine `resolveContext` and `composeWriteDecision`.

  /**
   * Does the row belong to the actor? It is the contributor guest rule (`ownOnly`): they only touch
   * the row they created. Returns only the decision: the 403 OWN_ROW_ONLY (with the
   * verb of each route) stays literal in the use-case, which is where the OpenAPI
   * generator reads the route errors from.
   */
  ownsRow(row: Row, actorUserId?: string): boolean {
    if (!actorUserId) return false
    return ObjectIds.refId(row.creator) === actorUserId
  }

  /**
   * The guards write decision turned into the `WRITE_RESTRICTED` refusal (the
   * same as `assertCanWriteParentRow`). Returns
   * the resolved context (or the one received in `ctx`) so the `composeSanitize` that
   * comes after does not resolve again. Without the forum channel cut: whoever
   * needs it uses `assertCanWriteParentRow`.
   */
  async assertCanWrite(input: {
    readonly table: Table
    readonly row: Row | null
    readonly actorUserId?: string
    readonly operation: RowWriteOperation
    readonly payload?: RowPayload | null
    readonly ctx?: GuardEvalContext
  }): Promise<Either<RowWriteRestricted, GuardEvalContext>> {
    const ctx = input.ctx ?? (await this.resolveContext(input.actorUserId))
    const decision = await this.composeWriteDecision(
      input.table._id.toString(),
      input.row,
      ctx,
      input.table,
      input.payload ?? null,
      input.operation,
    )

    if (decision.decision === 'deny') {
      return left({
        code: ROW_ACCESS_REFUSAL.WRITE_RESTRICTED,
        reason: decision.reason,
      })
    }

    return right(ctx)
  }

  /**
   * The cut of a rows listing: the guards fragment, the forum private
   * channel one and the caller `extra` (draft...), in a single filter.
   * An absent or empty fragment cuts nothing; with none, `undefined`.
   *
   * The listing, the CSV export and the forum mention count built this
   * same junction, and all three need to return the same cut.
   */
  async composeVisibleListQuery(input: {
    readonly table: Table
    readonly actorUserId?: string
    readonly extra?: ReadonlyArray<QueryFilter | null>
  }): Promise<QueryFilter | undefined> {
    const ctx = await this.resolveContext(input.actorUserId)
    const guardQuery = await this.composeListQuery(
      input.table._id.toString(),
      {},
      ctx,
      input.table,
    )

    const present = [
      guardQuery,
      this.channelListQuery(input.table, input.actorUserId),
      ...(input.extra ?? []),
    ].filter(
      (fragment): fragment is QueryFilter =>
        fragment !== null && Object.keys(fragment).length > 0,
    )
    if (present.length === 0) return undefined
    if (present.length === 1) return present[0]
    return { $and: present }
  }

  /**
   * The cut of a whole-table read by a bulk tool (export, clone): the listing's
   * cut (`composeVisibleListQuery`), or `undefined` for a privileged actor, who
   * moves the table whole, as the tools always let them.
   */
  async composeBulkReadQuery(input: {
    readonly table: Table
    readonly actorUserId: string
  }): Promise<QueryFilter | undefined> {
    const ctx = await this.resolveContext(input.actorUserId)
    if (ctx.isPrivileged) return undefined
    return await this.composeVisibleListQuery(input)
  }

  /**
   * The parent row of a group item, already read, released for reading: the
   * ROW_NOT_FOUND refusal when it does not exist or when the actor cannot read it (forum channel
   * or guard), through `assertCanReadParentRow`.
   */
  async readableParentRow(input: {
    readonly table: Table
    readonly row: Row | null
    readonly actorUserId?: string
  }): Promise<Either<RowNotFound, Row>> {
    if (!input.row) return left({ code: ROW_ACCESS_REFUSAL.ROW_NOT_FOUND })

    const denied = await this.assertCanReadParentRow({
      table: input.table,
      row: input.row,
      actorUserId: input.actorUserId,
    })
    if (denied) return left(denied)

    return right(input.row)
  }

  /**
   * Loads the row by `_id` and releases it only to whoever can read it. A row the
   * actor cannot read answers exactly as a missing one (ROW_NOT_FOUND), so every
   * 403/409 of the caller comes after this and never confirms the row exists.
   */
  async findReadableRow(input: {
    readonly table: Table
    readonly _id: string
    readonly actorUserId?: string
    readonly includeTrashed?: boolean
    readonly populate?: boolean
  }): Promise<Either<RowNotFound, Row>> {
    return await this.readableParentRow({
      table: input.table,
      row: await this.rowService.findOne({
        table: input.table,
        query: { _id: input._id },
        includeTrashed: input.includeTrashed,
        populate: input.populate,
      }),
      actorUserId: input.actorUserId,
    })
  }

  /**
   * The rows the actor can write, in the received order; the denied ones vanish
   * silently. Each caller brings the rows from its own source (with or without
   * trash). A privileged actor gets all.
   */
  async filterWritableRows(input: {
    readonly table: Table
    readonly rows: Row[]
    readonly ctx: GuardEvalContext
    readonly operation: RowWriteOperation
  }): Promise<Row[]> {
    if (input.ctx.isPrivileged) return input.rows

    const tableId = input.table._id.toString()
    const writable: Row[] = []
    for (const row of input.rows) {
      const decision = await this.composeWriteDecision(
        tableId,
        row,
        input.ctx,
        input.table,
        null,
        input.operation,
      )
      if (decision.decision === 'deny') continue
      writable.push(row)
    }

    return writable
  }

  /**
   * A forum private channel the actor is not part of. The rule already applied to the
   * rows listing (`listQuery`) and to message writing, but not to the generic
   * group routes: `GET /rows/:id/groups/mensagens` returned the messages
   * of any private channel, and `PUT`/`DELETE` there edited those of others.
   */
  private outsideForumChannel(
    table: Table,
    row: Row,
    actorUserId?: string,
  ): boolean {
    const config = this.forumChannel.resolveConfig(table)
    if (!config) return false
    return !this.forumChannel.allowsUser(row, config, actorUserId)
  }

  /**
   * A forum private channel as a query fragment: the decision is per row,
   * so the listing applies it along with the row-access-guard.
   */
  private channelListQuery(
    table: Table,
    actorUserId?: string,
  ): QueryFilter | null {
    const config = this.forumChannel.resolveConfig(table)
    if (!config) return null
    return this.forumChannel.listQuery(config, actorUserId)
  }

  // Per-instance registry. Before it was a module-scope `const GUARDS = {}`
  // mutated by a static method: global state hidden behind a
  // service, which leaked between specs.
  private readonly guards: Record<string, RowAccessGuard> = {}

  /**
   * Keeps only the ids whose row the actor can write. Denied rows vanish
   * silently, the same behavior as `__ownOnly`. A privileged actor bypasses.
   */
  async filterWritableIds(input: {
    readonly table: Table
    readonly ids: string[]
    readonly actorUserId?: string
    readonly operation: RowWriteOperation
  }): Promise<string[]> {
    const ctx = await this.resolveContext(input.actorUserId)
    if (ctx.isPrivileged) return input.ids

    // The bulk operations include restoring and deleting from the trash, so the
    // guard needs to see already discarded rows.
    const loaded = await Promise.all(
      input.ids.map(async (_id) => {
        const row = await this.rowService.findOne({
          table: input.table,
          query: { _id },
          includeTrashed: true,
        })
        return { _id, row }
      }),
    )

    const rows: Row[] = []
    for (const { row } of loaded) if (row) rows.push(row)

    const writable = new Set(
      await this.filterWritableRows({
        table: input.table,
        rows,
        ctx,
        operation: input.operation,
      }),
    )

    return loaded
      .filter(({ row }) => row !== null && writable.has(row))
      .map(({ _id }) => _id)
  }

  /**
   * A group item is a subdocument of the parent row: whoever cannot read the row cannot read the
   * items. Without this, a row hidden by the guard in the listing had the
   * group content accessible through `/rows/:rowId/groups/:groupSlug`.
   * Refuses as ROW_NOT_FOUND (and not a denied write) so as not to leak the
   * row existence.
   */
  async assertCanReadParentRow(input: {
    readonly table: Table
    readonly row: Row
    readonly actorUserId?: string
  }): Promise<RowNotFound | null> {
    if (this.outsideForumChannel(input.table, input.row, input.actorUserId)) {
      return { code: ROW_ACCESS_REFUSAL.ROW_NOT_FOUND }
    }

    const ctx = await this.resolveContext(input.actorUserId)
    const canRead = await this.composeReadDecision(
      input.table._id.toString(),
      input.row,
      ctx,
      input.table,
    )

    // NotFound (not Forbidden) so as not to leak the row existence.
    if (!canRead) return { code: ROW_ACCESS_REFUSAL.ROW_NOT_FOUND }

    return null
  }

  async assertCanWriteParentRow(input: {
    readonly table: Table
    readonly row: Row
    readonly actorUserId?: string
    readonly operation: RowWriteOperation
  }): Promise<RowNotFound | RowWriteRestricted | null> {
    // NotFound, as on read: the private channel does not exist for whoever is outside.
    if (this.outsideForumChannel(input.table, input.row, input.actorUserId)) {
      return { code: ROW_ACCESS_REFUSAL.ROW_NOT_FOUND }
    }

    const ctx = await this.resolveContext(input.actorUserId)
    const decision = await this.composeWriteDecision(
      input.table._id.toString(),
      input.row,
      ctx,
      input.table,
      null,
      input.operation,
    )

    if (decision.decision === 'deny') {
      return {
        code: ROW_ACCESS_REFUSAL.WRITE_RESTRICTED,
        reason: decision.reason,
      }
    }

    return null
  }

  /**
   * The plugin registers itself at boot, by its own `pluginKey`. Before, the registration
   * happened in this service constructor, which for that imported the
   * concrete plugin class — no extension was removable.
   */
  register(guard: RowAccessGuard): void {
    this.guards[guard.pluginKey] = guard
  }

  /**
   * The guard registered under the key, or `null`. Whoever needs the `settingsSchema`
   * or the `onTableBound` of a plugin asks here, instead of importing the
   * class.
   */
  getGuard(pluginKey: string): RowAccessGuard | null {
    return this.guards[pluginKey] ?? null
  }

  // ── Context resolution ─────────────────────────────────────────────────────

  /**
   * Resolves the GuardEvalContext for a given userId.
   * If userId is undefined (visitor), returns an empty context without privilege.
   */
  async resolveContext(userId: string | undefined): Promise<GuardEvalContext> {
    if (!userId) {
      return {
        user: undefined,
        userId: undefined,
        groupIds: new Set<string>(),
        isPrivileged: false,
      }
    }

    const user = await this.users.findActiveView(userId)
    if (!user) {
      return {
        user: undefined,
        userId,
        groupIds: new Set<string>(),
        isPrivileged: false,
      }
    }

    const groupIds = await this.userGroup.resolveUserGroupIds(user)
    const isPrivileged = await this.userGroup.isPrivileged(user)

    return {
      user: {
        sub: user._id,
        email: user.email,
        // Through the group closure, as in the rest of the code: `user.group` arrives
        // hydrated (an object), and reading it as a string always gave REGISTERED.
        role: UserRoles.resolve(user),
        type: 'ACCESS',
      },
      userId,
      groupIds,
      isPrivileged,
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private extractTableSettings(
    // `tableSettings` may arrive absent (a document written when the empty
    // object was removed on persistence), hence optional.
    extension: { tableSettings?: Record<string, RowGuardSettings> },
    tableId: string,
  ): RowGuardSettings {
    return extension.tableSettings?.[tableId] ?? {}
  }

  /**
   * The table **has** a guard configured in this extension.
   *
   * The stored settings are the trace that someone configured the ACL of this
   * table; the specific `tableScope` is the binding the configuration route
   * writes along. Either one is enough.
   */
  private isTableBound(extension: Extension, tableId: string): boolean {
    if (extension.tableSettings?.[tableId] !== undefined) return true
    if (extension.tableScope.mode !== EXTENSION_TABLE_SCOPE_MODE.SPECIFIC)
      return false
    return extension.tableScope.tableIds.includes(tableId)
  }

  /**
   * The manifest declares itself a row guard (`placement.kind`). A plugin that is not
   * a guard (cascade-dropdown, register-ip...) also writes `tableScope`, and
   * counted as a binding it became an "unregistered guard" and denied every
   * row of the table to whoever is not privileged (FE-017).
   */
  private declaresRowGuard(extension: Extension): boolean {
    const placement = Json.objectFrom(extension.manifestSnapshot?.placement)
    return placement?.kind === PLUGIN_KIND.ROW_ACCESS_GUARD
  }

  private async resolveGuards(tableId: string): Promise<GuardResolution> {
    // `available` is a disk fact and lives in the catalog; `enabled` and `tableScope`
    // are the **environment** decision, so the cut by them can only happen
    // after the merge; filtering in the query would read what the installation decided.
    const merged = await this.extensionState.listAvailable()

    const active: GuardResolution['active'] = []
    const unavailable: string[] = []

    // Every exit of this loop without enforcing goes through here. A guard skipped
    // silently was what left C19 open: whoever turned off the extension saw
    // nothing, and whoever read the table neither.
    const skip = (bound: boolean, reason: string): void => {
      if (!bound) return
      logger.warn(`[row-access-guard] tabela ${tableId}: ${reason}`)
    }

    for (const ext of merged) {
      const pluginKey = `${ext.pkg}:${ext.extensionId}`
      if (!this.guards[pluginKey] && !this.declaresRowGuard(ext)) continue
      const bound = this.isTableBound(ext, tableId)

      // **Conditional** fail-closed: only denies when the table has a configured guard
      // and it vanished. A table without any configuration stays
      // open -- it is most of them, and it is the legitimate case of decision #2.
      if (!this.extensionState.isActive(ext)) {
        if (bound) unavailable.push(`${pluginKey}: extensão desativada`)
        skip(bound, `${pluginKey} pulado: extensão desativada, acesso negado`)
        continue
      }

      const guard = this.guards[pluginKey]
      if (!guard) {
        if (bound) unavailable.push(`${pluginKey}: guard não registrado`)
        skip(bound, `${pluginKey} pulado: guard não registrado, acesso negado`)
        continue
      }

      // `none` is the factory default: nobody bound the plugin to any table.
      // Nothing to enforce -- it is most tables. With stored table settings,
      // however, the ACL exists and nobody applies it: denies, like
      // the disabled extension (F4-10, decision #52).
      if (ext.tableScope.mode === EXTENSION_TABLE_SCOPE_MODE.NONE) {
        if (bound)
          unavailable.push(`${pluginKey}: settings gravadas com escopo 'none'`)
        skip(
          bound,
          `${pluginKey} pulado: há settings gravadas, mas o escopo é 'none', acesso negado`,
        )
        continue
      }

      if (ext.tableScope.mode === EXTENSION_TABLE_SCOPE_MODE.ALL) {
        // An **explicit** operator choice. A guard that declares it does not know how to
        // enforce scope-all cannot simply vanish here: it was that
        // `continue` that made "bind to all tables" turn off the guard
        // on all of them, with the interface announcing the opposite.
        if (!guard.supportsScopeAll) {
          unavailable.push(
            `${pluginKey}: vinculado a todas as tabelas, mas o guard não suporta scope-all`,
          )
          skip(
            true,
            `${pluginKey} pulado: vinculado a todas as tabelas e o guard não suporta scope-all, acesso negado`,
          )
          continue
        }
        active.push({
          guard,
          settings: this.extractTableSettings(ext, tableId),
        })
        continue
      }

      if (!ext.tableScope.tableIds.includes(tableId)) {
        skip(
          bound,
          `${pluginKey} pulado: há settings gravadas, mas a tabela está fora do escopo`,
        )
        continue
      }

      active.push({ guard, settings: this.extractTableSettings(ext, tableId) })
    }

    return { active, unavailable }
  }

  // ── Compose helpers ─────────────────────────────────────────────────────────

  /**
   * Composes the Mongo query with all active guards.
   * Privileged bypass: returns baseQuery unchanged.
   *
   * Every fragment goes in with AND (decision #8): one guard does not open what another
   * closes. Before, the `permissive` guard fragment went in as `OR` and
   * escaped the restrictive one -- the listing showed a row that `row-access`
   * denied.
   */
  async composeListQuery(
    tableId: string,
    baseQuery: QueryFilter,
    ctx: GuardEvalContext,
    table: Table,
  ): Promise<QueryFilter> {
    if (ctx.isPrivileged) return baseQuery
    const { active, unavailable } = await this.resolveGuards(tableId)
    if (unavailable.length) return this.blockedQuery(baseQuery)

    const fragments: QueryFilter[] = []
    const folders = this.folderRulesFor(table, ctx, 'VIEW_ROW')
    if (folders) fragments.push(this.folderAccess.listQuery(folders, ctx))
    for (const { guard, settings } of active) {
      const frag = guard.adjustListQuery({}, ctx, table, settings)
      if (Object.keys(frag).length === 0) continue // sentinel: the guard has nothing to contribute
      fragments.push(frag)
    }

    return this.buildRestrictedQuery(baseQuery, fragments)
  }

  /**
   * The folder rules (Documents layout) that hold for the actor, or `null`.
   * The table owner passes straight through, like the privileged one: it is
   * who organizes the folders and their permissions.
   */
  private folderRulesFor(
    table: Table,
    ctx: GuardEvalContext,
    action: FolderAction,
  ): FolderRules | null {
    if (ctx.userId && TableOwnership.ownerId(table) === ctx.userId) return null
    return this.folderAccess.rules(table, action)
  }

  /**
   * The write a folder refuses: touching an item of a folder without
   * UPDATE_ROW in it, or taking the item into such a folder.
   */
  private folderWriteDenial(
    table: Table,
    ctx: GuardEvalContext,
    row: Row | null,
    payload: RowPayload | null,
  ): GuardWriteDecision | null {
    const folders = this.folderRulesFor(table, ctx, 'UPDATE_ROW')
    if (!folders) return null
    const reason = 'Pasta sem permissão de edição para você'
    if (row && !this.folderAccess.rowAdmitted(folders, ctx, row))
      return { decision: 'deny', reason }
    if (
      payload &&
      folders.slug in payload &&
      !this.folderAccess.targetsAdmitted(folders, ctx, payload[folders.slug])
    )
      return { decision: 'deny', reason }
    return null
  }

  /** A fragment impossible to satisfy: the listing returns no row at all. */
  private blockedQuery(baseQuery: QueryFilter): QueryFilter {
    return this.buildRestrictedQuery(baseQuery, [{ _id: { $in: [] } }])
  }

  private buildRestrictedQuery(
    baseQuery: QueryFilter,
    restrictive: QueryFilter[],
  ): QueryFilter {
    if (!restrictive.length) return baseQuery
    const existingAnd: QueryValue[] = []
    const and = baseQuery.$and
    if (RowValues.isList(and)) existingAnd.push(...and)
    return {
      ...baseQuery,
      $and: [...existingAnd, ...restrictive],
    }
  }

  /**
   * Composes canRead across all active guards. `deny` from any guard
   * wins (decision #8); `abstain` keeps allowing (decision #2).
   */
  async composeReadDecision(
    tableId: string,
    row: Row,
    ctx: GuardEvalContext,
    table: Table,
  ): Promise<boolean> {
    if (ctx.isPrivileged) return true
    const folders = this.folderRulesFor(table, ctx, 'VIEW_ROW')
    if (folders && !this.folderAccess.rowAdmitted(folders, ctx, row))
      return false
    const { active, unavailable } = await this.resolveGuards(tableId)
    if (unavailable.length) return false
    for (const { guard, settings } of active) {
      if (guard.canRead(row, ctx, table, settings) === 'deny') return false
    }
    return true
  }

  /**
   * Composes canWrite across all active guards. The first `deny` wins
   * (decision #8); `abstain` keeps allowing (decision #2).
   */
  async composeWriteDecision(
    tableId: string,
    row: Row | null,
    ctx: GuardEvalContext,
    table: Table,
    payload: RowPayload | null,
    operation: RowWriteOperation,
  ): Promise<GuardWriteDecision> {
    // A private forum channel the actor is not in, on every write path: the
    // generic row routes (update, reaction, evaluation, auto-save, trash,
    // bulk) only checked the guards, so a non-member with UPDATE_ROW read the
    // channel in the response and added itself to it. Before the privileged
    // bypass, as the channel listing and the group routes already do.
    if (row && this.outsideForumChannel(table, row, ctx.userId)) {
      return { decision: 'deny', reason: 'Canal privado do fórum' }
    }
    if (ctx.isPrivileged) return { decision: 'allow' }
    const folderDenial = this.folderWriteDenial(table, ctx, row, payload)
    if (folderDenial) return folderDenial
    const { active, unavailable } = await this.resolveGuards(tableId)
    if (unavailable.length) {
      return {
        decision: 'deny',
        reason: 'Guarda de acesso indisponível para esta tabela',
      }
    }
    for (const { guard, settings } of active) {
      const d = guard.canWrite(row, ctx, table, payload, operation, settings)
      if (d.decision === 'deny') return d
    }
    return { decision: 'allow' }
  }

  /**
   * Composes sanitizeWritePayload across all restrictive guards (stable order by pluginKey).
   * Privileged bypass: returns the payload unchanged.
   */
  async composeSanitize(
    tableId: string,
    payload: RowPayload,
    ctx: GuardEvalContext,
    table: Table,
    operation: Exclude<RowWriteOperation, 'delete'>,
    currentRow: Row | null,
  ): Promise<RowPayload> {
    if (ctx.isPrivileged) return payload
    // It does not need the closed branch: the write was already denied by
    // `composeWriteDecision` before getting here.
    const { active } = await this.resolveGuards(tableId)
    const restrictiveSorted = active
      .filter((a) => a.guard.category === 'restrictive')
      .sort((a, b) => a.guard.pluginKey.localeCompare(b.guard.pluginKey))
    let out = { ...payload }
    for (const { guard, settings } of restrictiveSorted) {
      out = guard.sanitizeWritePayload(
        out,
        ctx,
        table,
        operation,
        currentRow,
        settings,
      )
    }
    return out
  }
}
