import { RowValues } from '@lowcodejs/shared'
/**
 * RowAccessGuard: a single plugin that applies:
 *   1) Visibility per group (groupMatrix matrix: value -> group ids)
 *   2) Creator bypass (optional via settings)
 *   3) Time window (off / createdAt-sliding / createdAt-fixed / field-range)
 *
 * NOTE: The privileged bypass (MASTER / ADMINISTRATOR) is applied GLOBALLY
 * by RowAccessGuardService before invoking any guard. This guard assumes
 * that `ctx.isPrivileged` will NEVER be true here.
 *
 * Category: 'restrictive', but the query fragment includes an internal $or
 * for the creator-bypass when enabled. The service only wraps
 * the fragment via $and (without inspecting the content), so the semantics stay
 * preserved.
 *
 * The dependency (the provisioner) arrives through constructor injection
 * (@Service + di-registry), with no global setter nor manual wiring.
 */
import type {
  Row,
  Table,
  RowFieldSource,
  RowGuardSettings,
  RowPayload,
  QueryFilter,
  RowFieldValue,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { left, right } from '#core/either'
import type { Either } from '#core/either'
import type { Translate } from '#core/i18n'
import { validationOptions } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { ObjectIds } from '#repositories/shared/object-id'
import { DateContract } from '#services/date/date.contract'
import type {
  GuardAccessDecision,
  GuardBindResult,
  GuardCategory,
  GuardEvalContext,
  GuardWriteDecision,
  RowAccessGuard,
} from '#services/row-access-guard/row-access-guard.service'

import { asVisibilityArray } from './_shared.visibility'
import { RowAccessProvisionerContract } from './row-access-provisioner.contract'
import {
  DEFAULT_ROW_ACCESS_SETTINGS,
  type DateWindowSettings,
  type RowAccessSettings,
  RowAccessSettingsConfigureValidator,
  RowAccessSettingsReader,
  RowAccessSettingsSchema,
} from './settings-schema'

// ── Constants ─────────────────────────────────────────────────────────────────

export const ROW_ACCESS_PLUGIN_KEY = 'core:row-access'

/** The two sides of a time window mode: listing filter and `canRead`
 *  predicate. They always go together -- see `dateWindowMode`. */
type DateWindowMode = {
  query: () => QueryFilter
  passes: (row: Row) => boolean
}

@Service()
export class RowAccessControlGuard implements RowAccessGuard {
  readonly pluginKey = ROW_ACCESS_PLUGIN_KEY
  readonly category: GuardCategory = 'restrictive'
  /**
   * This guard does not know how to enforce "all tables": what it evaluates are the
   * **per-table** settings, and the visibility field they name only
   * exists where the provisioner created it.
   *
   * The declaration now closes instead of opening. While `all` was also the
   * factory default, the service had to skip the guard so as not to block
   * every table of every installation -- and whoever chose `all` on purpose fell
   * into the same `continue`, unprotecting everything. With `none` taking the role of
   * "never configured", `all` becomes a choice again, and a choice this guard
   * does not serve becomes a recorded denial, not silence.
   */
  readonly supportsScopeAll = false
  readonly settingsSchema = RowAccessSettingsConfigureValidator
  readonly defaultSettings: RowGuardSettings = {
    ...DEFAULT_ROW_ACCESS_SETTINGS,
  }

  constructor(
    private readonly provisioner: RowAccessProvisionerContract,
    private readonly date: DateContract,
  ) {}

  /**
   * The already stored settings, completed with whatever is missing.
   *
   * The check happens on **write** (`onTableBound` and the configuration
   * route): `canRead` and `adjustListQuery` are synchronous and run on every
   * request.
   */
  /**
   * The same check as `validateSettings`, but with the messages in the Left instead of
   * an exception — for whoever configures in bulk and needs to skip the invalid
   * table instead of bringing down the whole request.
   */
  checkSettings(raw: RowGuardSettings): Either<string[], RowGuardSettings> {
    if (RowAccessSettingsReader.isEmpty(raw)) {
      return right({ ...DEFAULT_ROW_ACCESS_SETTINGS })
    }

    const result = RowAccessSettingsConfigureValidator.safeParse(
      RowAccessSettingsSchema.completeRowAccessSettings(raw),
      validationOptions('pt-BR'),
    )

    if (!result.success) {
      return left(
        result.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      )
    }

    return right({ ...result.data })
  }

  /**
   * The settings checked by the validator, on write.
   *
   * Empty settings keep falling back to the default: the bind may arrive before
   * the operator configures anything.
   */
  private validateSettings(raw: RowGuardSettings): RowAccessSettings {
    if (RowAccessSettingsReader.isEmpty(raw)) {
      return DEFAULT_ROW_ACCESS_SETTINGS
    }

    return RowAccessSettingsConfigureValidator.parse(
      RowAccessSettingsSchema.completeRowAccessSettings(raw),
      validationOptions('pt-BR'),
    )
  }

  /** A fragment no row satisfies: blocks the listing by the field. */
  private blocked(slug: string): QueryFilter {
    return { [slug]: { $in: ['__BLOCKED__'] } }
  }

  // ── Helpers: visibility field (DROPDOWN stored as array) ──────────────────────

  private readVisibility(
    source: RowFieldSource | undefined,
    slug: string,
  ): string | undefined {
    if (!source) return undefined
    const value = source[slug]
    const first = RowValues.listOrNull(value)?.[0] ?? value
    // The DROPDOWN option value: text, or a number stored by an import.
    const scalar = RowValues.scalarOrNull(first)
    if (scalar === null) return undefined
    return String(scalar)
  }

  // ── Helpers: creator-bypass ───────────────────────────────────────────────────

  private rowCreatorMatchesUser(
    row: Row | null | undefined,
    ctx: GuardEvalContext,
  ): boolean {
    if (!row) return false
    const creator = RowValues.nonEmptyText(row.creator)
    if (!creator) return false
    if (!ctx.userId) return false
    return creator === ctx.userId
  }

  // ── Helpers: date-window ──────────────────────────────────────────────────────

  private asDate(value: RowFieldValue | Date): Date | null {
    const date = RowValues.dateOrNull(value)
    if (date) {
      if (isNaN(date.getTime())) return null
      return date
    }
    const text = RowValues.textOrNull(value)
    if (text !== null) return this.date.parse(text)
    return null
  }

  /**
   * BOTH sides of the time window in the same table: `query` is the filter the
   * listing applies, `passes` is the predicate `canRead` evaluates.
   *
   * They were two tables paired only by a comment ("Mirrors ..."); diverging
   * between them made the listing show a row `canRead` denied. Here a
   * new mode does not compile without both sides.
   *
   * The re-narrow guard in each entry reopens the discriminated union inside the
   * closure and returns the no-op: `{}` in the query, `true` in the predicate -- a badly
   * configured window does not block reading.
   */
  private dateWindowMode(
    settings: DateWindowSettings,
    now: Date,
  ): DateWindowMode {
    const BY_MODE = {
      off: {
        query: (): QueryFilter => ({}),
        passes: (): boolean => true,
      },

      'createdAt-sliding': {
        query: (): QueryFilter => {
          if (settings.mode !== 'createdAt-sliding') return {}
          return {
            createdAt: { $gte: this.date.addDays(now, -settings.slidingDays) },
          }
        },
        passes: (row: Row): boolean => {
          if (settings.mode !== 'createdAt-sliding') return true

          const created = this.asDate(row.createdAt)
          if (!created) return true // without createdAt: does not block
          const threshold = this.date.addDays(now, -settings.slidingDays)
          return created >= threshold
        },
      },

      'createdAt-fixed': {
        query: (): QueryFilter => {
          if (settings.mode !== 'createdAt-fixed') return {}

          const range: Partial<Record<'$gte' | '$lte', Date>> = {}
          const from = this.date.parse(settings.fixedFrom)
          const to = this.date.parse(settings.fixedTo)
          if (from) range.$gte = from
          if (to) range.$lte = to
          if (Object.keys(range).length === 0) return {}
          return { createdAt: range }
        },
        passes: (row: Row): boolean => {
          if (settings.mode !== 'createdAt-fixed') return true

          const created = this.asDate(row.createdAt)
          if (!created) return true
          const from = this.date.parse(settings.fixedFrom)
          const to = this.date.parse(settings.fixedTo)
          if (from && created < from) return false
          if (to && created > to) return false
          return true
        },
      },

      'field-range': {
        query: (): QueryFilter => {
          if (settings.mode !== 'field-range') return {}
          return {
            [settings.validFromSlug]: { $lte: now },
            [settings.validUntilSlug]: { $gte: now },
          }
        },
        passes: (row: Row): boolean => {
          if (settings.mode !== 'field-range') return true

          const from = this.asDate(row[settings.validFromSlug])
          const until = this.asDate(row[settings.validUntilSlug])
          if (from && now < from) return false
          if (until && now > until) return false
          return true
        },
      },
    } as const satisfies Record<DateWindowSettings['mode'], DateWindowMode>

    return BY_MODE[settings.mode]
  }

  private buildDateWindowQuery(
    settings: DateWindowSettings,
    now: Date,
  ): QueryFilter {
    return this.dateWindowMode(settings, now).query()
  }

  private rowPassesDateWindow(
    row: Row,
    settings: DateWindowSettings,
    now: Date,
  ): boolean {
    return this.dateWindowMode(settings, now).passes(row)
  }

  // ── Helpers: visibility-by-group ──────────────────────────────────────────────

  /**
   * Group IDs that may see rows with this visibility value.
   * Empty = no group sees it (except the creator via creator-bypass and the privileged).
   */
  private groupIdsForValue(
    settings: RowAccessSettings,
    value: string | undefined,
  ): string[] {
    if (!value) return []
    return settings.visibility.groupMatrix[value] ?? []
  }

  /**
   * Checks whether some group of the user context has access to the value.
   */
  private ctxCanSeeValue(
    settings: RowAccessSettings,
    value: string | undefined,
    ctx: GuardEvalContext,
  ): boolean {
    const allowedGroupIds = this.groupIdsForValue(settings, value)
    if (allowedGroupIds.length === 0) return false
    return allowedGroupIds.some((gid) => ctx.groupIds.has(gid))
  }

  /**
   * Values the user context may see (to build the $in in the query).
   */
  private visibleValuesForCtx(
    settings: RowAccessSettings,
    ctx: GuardEvalContext,
  ): string[] {
    return settings.visibility.values.filter((value) =>
      this.ctxCanSeeValue(settings, value, ctx),
    )
  }

  // ── Helpers: visibility by USER_GROUP field ──────────────────────────────────

  /**
   * Group IDs stored in a USER_GROUP field of the row. The value may arrive as an
   * array of raw ids (before the populate) or of populated docs (`{ _id }`).
   */
  private readGroupIds(
    source: RowFieldSource | undefined,
    slug: string,
  ): string[] {
    if (!source) return []
    return RowValues.listOrEmpty(source[slug])
      .map((item) => ObjectIds.idOfOrNull(item))
      .filter((id): id is string => Boolean(id))
  }

  /**
   * True if some group of the user context is among the field's groups.
   */
  private ctxIntersectsRowGroups(
    rowGroupIds: string[],
    ctx: GuardEvalContext,
  ): boolean {
    return rowGroupIds.some((gid) => ctx.groupIds.has(gid))
  }

  // ── Guard ─────────────────────────────────────────────────────────────────────

  async onTableBound(
    t: Translate,
    table: Table,
    rawSettings: RowGuardSettings,
  ): Promise<Either<HTTPException, GuardBindResult>> {
    // The guard's only asynchronous point, and that is why it is the one that validates:
    // `canRead` and `adjustListQuery` read settings already checked here.
    const settings = this.validateSettings(rawSettings)

    // Provisioning a field and writing a schema is not the job of a read
    // guard: `RowAccessProvisioner` does it.
    return this.provisioner.provision(t, table, settings)
  }

  /**
   * Builds a Mongo query fragment.
   *
   * - Without userId: blocks with visibility on; otherwise, only the date window.
   * - With ctx: combines the restrictive ones (visibility + dateWindow) via AND.
   *   If creator-bypass is enabled: wraps everything in
   *   { $or: [restrictive, { creator: ctx.userId }] }.
   */
  adjustListQuery(
    _query: QueryFilter,
    ctx: GuardEvalContext,
    _table: Table,
    rawSettings: RowGuardSettings,
  ): QueryFilter {
    const settings = RowAccessSettingsReader.parse(rawSettings)

    // FIX: a visitor without userId must be blocked when visibility is enabled.
    // Returning {} would be "no restriction", which would leak every row to visitors.
    // canRead already denies visitors; here we ensure consistency in the listing.
    if (!ctx.userId) {
      // A fragment impossible to satisfy: blocks the listing entirely
      // when any restrictive per-group mode is enabled.
      if (settings.visibility.enabled) {
        return this.blocked(settings.visibility.fieldSlug)
      }
      if (settings.fieldVisibility.enabled) {
        return this.blocked(settings.fieldVisibility.fieldSlug ?? '')
      }
      // Without group visibility the date window still applies to a visitor,
      // as `canRead` does; there is no creator bypass without a userId.
      return this.buildDateWindowQuery(settings.dateWindow, new Date())
    }

    const restrictiveParts: QueryFilter[] = []

    // visibility per group
    if (settings.visibility.enabled) {
      const allowed = this.visibleValuesForCtx(settings, ctx)
      if (allowed.length === 0) {
        // No group of the user sees any value, so it blocks everything
        restrictiveParts.push(this.blocked(settings.visibility.fieldSlug))
      } else {
        restrictiveParts.push({
          [settings.visibility.fieldSlug]: { $in: allowed },
        })
      }
    }

    // visibility by USER_GROUP field: the row is visible if some group of the user
    // is among the groups stored in the field.
    if (settings.fieldVisibility.enabled) {
      const slug = settings.fieldVisibility.fieldSlug ?? ''
      const groupIds = [...ctx.groupIds]
      if (groupIds.length === 0) {
        restrictiveParts.push(this.blocked(slug))
      } else {
        restrictiveParts.push({ [slug]: { $in: groupIds } })
      }
    }

    // dateWindow
    const dateFrag = this.buildDateWindowQuery(settings.dateWindow, new Date())
    if (Object.keys(dateFrag).length > 0) restrictiveParts.push(dateFrag)

    const restrictive = this.combineRestrictiveParts(restrictiveParts)

    // creator-bypass
    if (!settings.creatorBypass.enabled) return restrictive

    const permissive = { creator: ctx.userId }

    if (Object.keys(restrictive).length === 0) {
      // no restrictions; creator-bypass adds nothing useful
      return {}
    }

    return { $or: [restrictive, permissive] }
  }

  private combineRestrictiveParts(parts: QueryFilter[]): QueryFilter {
    const [only] = parts
    if (!only) return {}
    if (parts.length === 1) return only
    return { $and: parts }
  }

  /**
   * Tri-state:
   *  - creator-bypass match results in 'allow' (beats visibility/dateWindow)
   *  - visibility blocks: 'deny'
   *  - dateWindow blocks: 'deny'
   *  - all OK: 'abstain'
   */
  canRead(
    row: Row,
    ctx: GuardEvalContext,
    _table: Table,
    rawSettings: RowGuardSettings,
  ): GuardAccessDecision {
    const settings = RowAccessSettingsReader.parse(rawSettings)

    // 1. Creator bypass (allow beats everything)
    if (
      settings.creatorBypass.enabled &&
      this.rowCreatorMatchesUser(row, ctx)
    ) {
      return 'allow'
    }

    // 2. Visibility per group
    if (settings.visibility.enabled) {
      if (!ctx.userId) return 'deny' // visitante
      const vis = this.readVisibility(row, settings.visibility.fieldSlug)
      if (!this.ctxCanSeeValue(settings, vis, ctx)) return 'deny'
    }

    // 2b. Visibility by USER_GROUP field
    if (settings.fieldVisibility.enabled) {
      if (!ctx.userId) return 'deny' // visitante
      const rowGroups = this.readGroupIds(
        row,
        settings.fieldVisibility.fieldSlug ?? '',
      )
      if (!this.ctxIntersectsRowGroups(rowGroups, ctx)) return 'deny'
    }

    // 3. Date-window
    if (!this.rowPassesDateWindow(row, settings.dateWindow, new Date())) {
      return 'deny'
    }

    return 'abstain'
  }

  /**
   * Write decisions:
   *  - creator bypass approves update/delete of their own row
   *  - trying to set visibility to a value ctx cannot see: deny
   *  - rest: abstain
   */
  canWrite(
    currentRow: Row | null,
    ctx: GuardEvalContext,
    table: Table,
    payload: RowPayload | null,
    operation: 'create' | 'update' | 'delete',
    rawSettings: RowGuardSettings,
  ): GuardWriteDecision {
    const settings = RowAccessSettingsReader.parse(rawSettings)

    // 1. Creator bypass (update/delete)
    if (
      settings.creatorBypass.enabled &&
      operation !== 'create' &&
      this.rowCreatorMatchesUser(currentRow, ctx)
    ) {
      return { decision: 'allow' }
    }

    // 1b. The current row: whoever cannot READ the row neither edits nor deletes it.
    // Branch 2 below reads the visibility from the **payload**, which prevents escalating
    // the classification but does not prevent touching what cannot be seen; and `dateWindow`
    // was not evaluated on any write. They are the two checks, not one in
    // place of the other. Reusing `canRead` is on purpose: the read decision
    // already exists and writing a second copy of it would guarantee that one day the
    // two would diverge. Without this the update was also a read path --
    // the 200 returns the row `canRead` denied.
    if (operation !== 'create' && currentRow) {
      const readable = this.canRead(currentRow, ctx, table, rawSettings)
      if (readable === 'deny') {
        return { decision: 'deny', reason: 'ROW_WRITE_RESTRICTED' }
      }
    }

    // 2. Visibility: block a payload with a value not allowed for the ctx
    if (settings.visibility.enabled && payload && ctx.userId) {
      const incoming = this.readVisibility(
        payload,
        settings.visibility.fieldSlug,
      )
      if (incoming && !this.ctxCanSeeValue(settings, incoming, ctx)) {
        return { decision: 'deny', reason: 'ROW_WRITE_RESTRICTED' }
      }
    }

    // 2b. Visibility by USER_GROUP field: only edits/removes a row whose groups
    // intersect the user's (creator and privileged already left above).
    if (
      settings.fieldVisibility.enabled &&
      operation !== 'create' &&
      ctx.userId
    ) {
      const rowGroups = this.readGroupIds(
        currentRow ?? undefined,
        settings.fieldVisibility.fieldSlug ?? '',
      )
      if (!this.ctxIntersectsRowGroups(rowGroups, ctx)) {
        return { decision: 'deny', reason: 'ROW_WRITE_RESTRICTED' }
      }
    }

    return { decision: 'abstain' }
  }

  /**
   * Sanitize visibility in the payload:
   *  - create: if ctx did not choose an allowed value, assigns defaultValue
   *  - update: preserves the row's current value if the payload tries a forbidden value
   *
   * Date-window and creator-bypass do not sanitize payloads.
   */
  sanitizeWritePayload(
    payload: RowPayload,
    ctx: GuardEvalContext,
    _table: Table,
    operation: 'create' | 'update',
    currentRow: Row | null,
    rawSettings: RowGuardSettings,
  ): RowPayload {
    const settings = RowAccessSettingsReader.parse(rawSettings)
    if (!settings.visibility.enabled) return payload
    if (!ctx.userId) return payload // visitor, does not sanitize

    const slug = settings.visibility.fieldSlug
    const incoming = this.readVisibility(payload, slug)
    const incomingAllowed =
      incoming != null && this.ctxCanSeeValue(settings, incoming, ctx)

    if (operation === 'create') {
      if (incomingAllowed) {
        return { ...payload, [slug]: asVisibilityArray(incoming) }
      }
      // forces the first visible value or the defaultValue
      const fallback = this.visibleValuesForCtx(settings, ctx)[0]
      const defaultVisible = this.ctxCanSeeValue(
        settings,
        settings.visibility.defaultValue,
        ctx,
      )
      const finalValue = this.resolveCreateFallback(
        settings,
        defaultVisible,
        fallback,
      )
      return { ...payload, [slug]: asVisibilityArray(finalValue) }
    }

    // update: preserves the current value if the incoming one is forbidden; normalizes to an array
    if (incomingAllowed) {
      return { ...payload, [slug]: asVisibilityArray(incoming) }
    }
    const currentValue =
      this.readVisibility(currentRow ?? undefined, slug) ??
      settings.visibility.defaultValue
    return { ...payload, [slug]: asVisibilityArray(currentValue) }
  }

  private resolveCreateFallback(
    settings: RowAccessSettings,
    defaultVisible: boolean,
    fallback: string | undefined,
  ): string {
    if (defaultVisible) return settings.visibility.defaultValue
    return fallback ?? settings.visibility.defaultValue
  }
}
