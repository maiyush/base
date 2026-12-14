import type {
  Either,
  Field,
  FieldGroupItem,
  FieldValue,
  GroupConfiguration,
  Row,
  Merge,
  QueryFilter,
  QueryValue,
  RowPayload,
  RowRawFilters,
  RowWriteDocument,
  UpdateOperators,
} from '@lowcodejs/shared'
import { left, right, TitleFields } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { InvalidBulkFilter } from '#core/write-refusal'
import type {
  RowBatch,
  RowGroupItemPayload,
  RowMoveListPayload,
  RowReorderPayload,
  RowTable,
  RowHooks,
} from '#repositories/row/row.repository'
import { RowRepository } from '#repositories/row/row.repository'
import type { FilterOverflow } from '#services/field-filter/field-filter.service'
import type {
  RowPayloadValidateOptions,
  RowValidationErrors,
} from '#services/row-payload-validator/row-payload-validator.service'
import RowPayloadValidatorService from '#services/row-payload-validator/row-payload-validator.service'
import RowQueryService from '#services/row-query/row-query.service'
import { ScriptExecutionContract } from '#services/script-execution/script-execution.contract'
import SlugService from '#services/slug/slug.service'

export type { RowPayloadValidateOptions, RowValidationErrors }

export type {
  RowGroupItemPayload,
  RowMoveListItem,
  RowMoveListPayload,
  RowReorderItem,
  RowReorderPayload,
} from '#repositories/row/row.repository'

/**
 * Re-exported here on purpose: `ROW_NATIVE_KEYS` lives in the Row `internal/`,
 * and outsiders do not go in there. The script sandbox needs the same list
 * to refuse `field.set('creator', ...)`, and two lists would diverge on the day
 * a new native showed up.
 */
export { ROW_NATIVE_KEYS } from '../row-payload-validator/row-payload-validator.service'

/**
 * Context of a dynamic table so that the repository
 * can build the `RowStore` and the ref tree.
 * Uses the same type buildTable() expects.
 */
export type RowTableContext = RowTable

// ── Payloads ────────────────────────────────────────────────

export type RowCreatePayload = {
  readonly table: RowTableContext
  readonly data: RowWriteDocument
  /** The caller already ran `beforeSave` (see `SaveOptions.beforeSave`). */
  readonly beforeSaveDone?: boolean
}

export type RowFindOnePayload = {
  readonly table: RowTableContext
  readonly query: QueryFilter
  readonly populate?: boolean
  /**
   * By default `findOne` only sees active rows (`trashedAt: null`), like
   * `findMany`/`count`, which already filter through RowQueryService. Only whoever operates on
   * the trash (send/remove from the trash, permanent deletion, bulk
   * operations guard) passes `true`.
   */
  readonly includeTrashed?: boolean
}

export type RowFindManyPayload = {
  readonly table: RowTableContext
  readonly rawFilters?: RowRawFilters
  readonly skip: number
  readonly limit: number
  readonly sortField?: string
  readonly sortDirection?: 'asc' | 'desc'
  /** Extra Mongo query fragment (e.g. from the row-access-guard). Merged via $and into the final filter. */
  readonly guardQuery?: QueryFilter
  /** IDs to exclude from the result (excludeLinked filter in the 1:1/N:N autocomplete). */
  readonly excludeIds?: string[]
  /**
   * Opt-in projection: slugs of the fields the view actually renders.
   * When present, only these fields (plus the natives) are read, populated and
   * returned; avoids loading the whole table with deep populate just
   * to draw a card. Absent = all fields (default behavior).
   */
  readonly fieldSlugs?: string[]
  /**
   * Fields hidden for the requester (`FieldVisibilityService.hiddenSlugs`).
   *
   * The visibility cut was only a **response** cut: `project` erased the key
   * from the JSON after the query. Since `?<slug-oculto>=a` kept becoming an
   * unanchored `{$regex}` and `?order-<slug-oculto>=asc` kept sorting,
   * `meta.total` answered "there is a row whose hidden field contains `a`" —
   * a character-by-character extraction oracle. Here the same set becomes a
   * **predicate** cut: the hidden field leaves the list before the query
   * is built, so it is not a filter, search or sort key.
   *
   * Whoever passes it must also pass it in `count`, otherwise `meta.total` remains
   * the oracle output channel.
   */
  readonly hiddenSlugs?: Set<string>
}

export type RowUpdatePayload = {
  readonly table: RowTableContext
  readonly _id: string
  readonly data: RowWriteDocument
  /**
   * Runs the table `afterSave` script after writing. Only the route edit
   * asks for it: an internal write (reorder, mention, clone copy) is not "saving".
   */
  readonly afterSave?: boolean
}

export type RowSetFieldPayload = {
  readonly table: RowTableContext
  readonly _id: string
  readonly field: string
  readonly value: FieldValue['value']
}

export type RowBulkUpdatePayload = RowBatch

/** Batch permanent deletion: the same cut as the trash batch. */
export type RowBulkDeletePayload = RowBulkUpdatePayload

export type RowUpdateManyPayload = {
  readonly table: RowTableContext
  /**
   * A predicate by **field path**. A top-level key starting with `$` is refused
   * at runtime: `$where` runs JavaScript on the server, and `$expr`/`$function`
   * reach the same place. `$or`/`$and` fall along, on purpose — no
   * caller needs them, and allowing the top-level key brings `$where` back through the
   * branch path.
   */
  readonly filter: QueryFilter
  /**
   * Only `$set`. The contract exists for an idempotent backfill, not to operate
   * the collection: `$rename`, `$unset` and `$pull` from here would be an arbitrary
   * write without guard, mask or hook.
   */
  readonly update: { $set: QueryFilter }
}

// ── Contract ────────────────────────────────────────────────
//
// The row helpers return a decision or an error map, and the 403/404/422 stays
// literal in the use-case: the OpenAPI generator reads the `HTTPException` of the use-case and
// of the impl file of each service it calls, one level only. Moving the literal
// to a service took it away from the routes that reach it through a second level (MCP,
// `bulk-update`) or added it to every route that injects the service.
//
// Password (`row-secrecy/`) and raw access (`row-bulk-storage/`) left here: one
// decides what goes out in the response, the other skips guard, mask and validation — they do not
// fit on the same surface as the methods that apply all of that.

/**
 * The rows facade: builds the client query (`RowQueryService`), takes
 * the table scripts (`ScriptExecutionContract`) and the shareable slug
 * (`SlugService`), and delegates persistence, links and refs to
 * `RowRepository`.
 */
@Service()
export default class RowService {
  constructor(
    private readonly rows: RowRepository,
    private readonly query: RowQueryService,
    private readonly payloadValidator: RowPayloadValidatorService,
    private readonly slug: SlugService,
    private readonly scripts: ScriptExecutionContract,
  ) {}

  /**
   * The top-level key starting with `$` of a batch filter, or `null` when the
   * filter only has field paths.
   *
   * The filter shape is the contract: `updateMany` is the only facade method
   * that accepts a predicate built by the caller, and `$where` from it
   * runs JavaScript on the server (`$expr` and `$function` reach the same place).
   * `$or`/`$and` fall along, on purpose: allowing the top-level key would bring
   * `$where` back through the branch path.
   *
   * Returns the decision, not the error: it runs before touching the collection, outside a
   * transaction, and the caller translates it (`bulkFilterException`).
   */
  static fieldPathFilterRefusal(filter: QueryFilter): InvalidBulkFilter | null {
    const operator = Object.keys(filter).find((key) => key.startsWith('$'))
    if (!operator) return null
    return { operator }
  }

  // ── Core CRUD ─────────────────────────────────────────────

  async create(payload: RowCreatePayload): Promise<Row> {
    return this.rows.create(payload.table, payload.data, {
      hooks: this.scripts.rowHooks(payload.table),
      beforeSave: payload.beforeSaveDone !== true,
    })
  }

  async findOne(payload: RowFindOnePayload): Promise<Row | null> {
    return this.rows.findOne(payload.table, {
      filter: payload.query,
      includeTrashed: payload.includeTrashed,
      populate: payload.populate,
    })
  }

  /**
   * The client filter that went past the `$in` cap, or `null`. Whoever passes a
   * query string filter to `findMany`/`count` asks first and answers the
   * 400: both treat the excess as a caller bug (they throw `Error`).
   */
  async filterOverflow(
    table: RowTableContext,
    rawFilters: RowRawFilters,
    hiddenSlugs?: Set<string>,
  ): Promise<FilterOverflow | null> {
    return this.query.filterOverflow(table, rawFilters, hiddenSlugs)
  }

  async findMany(payload: RowFindManyPayload): Promise<Row[]> {
    return this.rows.findMany(payload.table, {
      filter: await this.query.scopedFilter(payload.table, {
        rawFilters: payload.rawFilters,
        hidden: payload.hiddenSlugs,
        guardQuery: payload.guardQuery,
        excludeIds: payload.excludeIds,
      }),
      sort: this.query.sortFor(
        payload.table,
        payload.rawFilters,
        payload.hiddenSlugs,
      ),
      skip: payload.skip,
      limit: payload.limit,
      fields: this.query.selectedFields(payload.table, payload.fieldSlugs),
    })
  }

  async count(
    table: RowTableContext,
    rawFilters?: RowRawFilters,
    guardQuery?: QueryFilter,
    excludeIds?: string[],
    hiddenSlugs?: Set<string>,
  ): Promise<number> {
    return this.rows.count(
      table,
      await this.query.scopedFilter(table, {
        rawFilters,
        hidden: hiddenSlugs,
        guardQuery,
        excludeIds,
      }),
    )
  }

  /**
   * Counts (non-trashed) rows whose `fieldSlug` field is exactly `value`,
   * ignoring `excludeRowId` (the row itself on update). Exact match, used by the
   * uniqueness validation (IS_UNIQUE / ARE_UNIQUE_VALUES). Differs from `count`,
   * which goes through RowQueryService and treats TEXT as a partial `$regex`.
   */
  async countFieldValue(
    table: RowTableContext,
    fieldSlug: string,
    value: QueryValue,
    excludeRowId: string | null = null,
  ): Promise<number> {
    return this.rows.countByValue(table, fieldSlug, value, {
      excludeId: excludeRowId,
    })
  }

  /** `null` when the row is gone (a race with a delete): the caller answers 404. */
  async update(payload: RowUpdatePayload): Promise<Row | null> {
    // Only the route edit runs `afterSave`: an internal write (reorder,
    // mention, clone copy) is not "saving".
    let hooks: RowHooks | undefined
    if (payload.afterSave) hooks = this.scripts.rowHooks(payload.table)
    return this.rows.update(payload.table, payload._id, payload.data, {
      hooks,
    })
  }

  /**
   * Reads several rows by _id WITHOUT populate. A cheap read for whoever only needs
   * the row scalars (e.g. evaluating the row-access-guard before reordering);
   * `findMany` builds and runs the whole populate tree.
   */
  async findManyByIds(table: RowTableContext, ids: string[]): Promise<Row[]> {
    // A trashed row stays out: the only caller is `reorder`.
    return this.rows.findLiveByIds(table, ids)
  }

  /**
   * Writes the position of several rows in a single bulkWrite. A path dedicated to
   * list drag-and-drop (kanban): writes only the order field, without populating,
   * validating the payload, running a script or notifying. Returns how many were changed.
   */
  async reorder(payload: RowReorderPayload): Promise<number> {
    return this.rows.reorder(payload)
  }

  /**
   * Swaps the column of several rows in a single bulkWrite, writing at once the
   * list field and the order one.
   *
   * **It does not run `beforeSave`, and that is the central decision of the feature.** The Kanban
   * template sends an e-mail on every change of `lista`; transferring a column of
   * 40 cards through the normal path would fire 40 e-mails to the same people.
   * Whoever transfers a whole column is reorganizing the board, not
   * communicating 40 changes — and the screen warns that the automations do not run.
   *
   * It is still a guarded write: the caller already filtered the rows through the
   * row-access-guard, and `creatorId` closes the contributor guest cut in the
   * bulkWrite filter itself.
   */
  async moveList(payload: RowMoveListPayload): Promise<number> {
    return this.rows.moveList(payload)
  }

  async deleteOne(table: RowTableContext, _id: string): Promise<boolean> {
    return this.rows.deleteOne(table, _id)
  }

  /**
   * Fills the `sharedRowSlug` of the rows that do not have one yet, from the table
   * slug field (`TitleFields.rowSlugField`). Whoever already has a slug keeps it:
   * a link in circulation does not change. Returns how many rows got a slug; without a
   * configured slug field, 0.
   */
  async backfillSlugs(table: RowTableContext): Promise<number> {
    const slugField = TitleFields.rowSlugField({
      layoutFieldsTitle: table.layoutFields?.title,
      rowSlugFieldId: table.rowSlugFieldId,
      fields: table.fields ?? [],
    })
    if (!slugField) return 0

    const pending = await this.rows.slugSources(table, slugField.slug, {
      pending: true,
    })
    if (pending.length === 0) return 0

    const slugs = this.slug.fillRowSlugs(
      pending,
      await this.rows.rowSlugs(table),
    )
    await this.rows.setSlugs(table, slugs, { onlyEmpty: true })
    return slugs.length
  }

  /**
   * Redoes the `sharedRowSlug` of all rows from the `fieldSlug` field
   * (or clears it, with `null`). Changing the table slug field left the existing rows
   * with the old or null slug, and the friendly link gave 404 until each
   * one was saved again. Returns how many rows were touched.
   */
  async regenerateSlugs(
    table: RowTableContext,
    fieldSlug: string | null,
  ): Promise<number> {
    const sources = await this.rows.slugSources(table, fieldSlug, {
      pending: false,
    })
    const slugs = this.slug.regenerateRowSlugs(sources)
    await this.rows.setSlugs(table, slugs, { onlyEmpty: false })
    return slugs.length
  }

  /** Lists the `sharedRowSlug` values already used on the table (to guarantee uniqueness). */
  async listSlugs(
    table: RowTableContext,
    excludeId?: string,
  ): Promise<string[]> {
    return this.rows.rowSlugs(table, excludeId)
  }

  // ── Field-level (reaction / evaluation) ───────────────────

  async setFieldAndSave(payload: RowSetFieldPayload): Promise<Row> {
    const row = await this.rows.setField(
      payload.table,
      payload._id,
      payload.field,
      payload.value,
    )
    if (!row) throw new Error('Row not found')
    return row
  }

  // ── Group rows (subdocumentos) ────────────────────────────

  async addGroupItem(
    payload: Merge<RowGroupItemPayload, { data: FieldGroupItem }>,
  ): Promise<Row> {
    return this.rows.addGroupItem(payload, this.scripts.rowHooks(payload.table))
  }

  async updateGroupItem(
    payload: Merge<
      RowGroupItemPayload,
      {
        itemId: string
        data: FieldGroupItem
      }
    >,
  ): Promise<Row> {
    return this.rows.updateGroupItem(
      payload,
      this.scripts.rowHooks(payload.table),
    )
  }

  async deleteGroupItem(
    payload: Merge<RowGroupItemPayload, { itemId: string }>,
  ): Promise<boolean> {
    return this.rows.deleteGroupItem(
      payload,
      this.scripts.rowHooks(payload.table),
    )
  }

  // ── Atomic update (forum-message) ─────────────────────────

  async findOneAndUpdate(
    table: RowTableContext,
    filter: QueryFilter,
    update: UpdateOperators,
  ): Promise<Row | null> {
    return this.rows.findOneAndUpdate(table, filter, update)
  }

  // ── Resolver helpers (csv-import) ─────────────────────────

  /**
   * Looks for rows where any of the `fieldSlugs` contains any of the `values`
   * (case-insensitive). Ignores rows with `trashed: true`.
   * Used by the CSV import worker to resolve display values of
   * RELATIONSHIP fields back to ObjectIds.
   */
  async findManyByFieldValues(
    table: RowTableContext,
    fieldSlugs: string[],
    values: string[],
  ): Promise<Row[]> {
    return this.rows.findByFieldValues(table, fieldSlugs, values)
  }

  // ── updateMany (backfill / guard) ─────────────────────────

  /**
   * Updates ALL rows matching the filter, with `$set` and nothing else.
   * Used by RowAccessGuard to backfill rows without the visibility field.
   * Idempotent: no effect if no row matches.
   *
   * Filter and update arrived raw and went straight to `model.updateMany`. It is the only
   * point of the facade that accepts a filter built by the caller, so its shape
   * is part of the contract, not the caller's taste: a filter with a top-level
   * operator comes back as `left` (`fieldPathFilterRefusal`), without touching the collection.
   */
  async updateMany(
    payload: RowUpdateManyPayload,
  ): Promise<Either<InvalidBulkFilter, number>> {
    const refusal = RowService.fieldPathFilterRefusal(payload.filter)
    if (refusal) return left(refusal)
    return right(
      await this.rows.updateMany(
        payload.table,
        payload.filter,
        payload.update.$set,
      ),
    )
  }

  // ── Validacao estrutural do payload ───────────────────────

  /**
   * The shape of each value through the `shared/` `RowSchemaBuilder` and what
   * depends on the field (option, category, id). Without a database; runs on every
   * write path, before `FieldValidationService`, which applies
   * the configurable rules of `field.validations[]` and queries the database.
   *
   * Slug to message map in the requested language, or `null` when the payload passes.
   */
  validatePayload(
    payload: RowPayload,
    fields: Field[],
    groups?: GroupConfiguration[],
    options?: RowPayloadValidateOptions,
  ): Promise<RowValidationErrors | null> {
    return this.payloadValidator.validate(payload, fields, groups, options)
  }

  /**
   * Does `validatePayload` enforce this field on create? See
   * `RowPayloadValidatorService.requiresValueOnCreate`: the batch upload
   * pre-checks the required ones by the same rule, without a diverging copy.
   */
  requiresValueOnCreate(field: Field): boolean {
    return this.payloadValidator.requiresValueOnCreate(field)
  }
}
