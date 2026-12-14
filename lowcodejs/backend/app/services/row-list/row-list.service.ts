import {
  type RelationshipSide,
  left,
  right,
  ROW_STATUS,
  TABLE_STYLE,
} from '@lowcodejs/shared'
import type {
  Either,
  Row,
  Merge,
  RowRawFilters,
  RowViewerSignals,
  QueryFilter,
  Table,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Paginated } from '#core/response'
import { ResponseEnvelope } from '#core/response'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowFavoriteRepository } from '#repositories/row-favorite/row-favorite.repository'
import { TableRepository } from '#repositories/table/table.repository'
import type { FilterOverflow } from '#services/field-filter/field-filter.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import RelationshipFkService from '#services/relationship-fk/relationship-fk.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'

/** The known listing parameters; the rest of the query is a per-field filter. */
export type RowListQuery = {
  readonly slug: string
  readonly page: number
  readonly perPage: number
  readonly search?: string
  /** Hides already linked records (autocomplete 1:1/N:N). */
  readonly excludeLinked?: boolean
  readonly relationshipId?: string
  readonly excludeSide?: RelationshipSide
  readonly excludeForRecordId?: string
  /** Self-relationship: hides the edited record itself. */
  readonly excludeSelfId?: string
  /** Relationship selector: a draft is not a selectable record. */
  readonly excludeDrafts?: boolean
  /** Opt-in projection: comma-separated slugs. */
  readonly fields?: string
  /** Only the reader's favorites (Documents layout). */
  readonly favorites?: boolean
}

/**
 * A page to list. The whole query goes on as a raw filter to
 * `RowService`, which separates the dynamic filters (field slug as
 * key) from the known parameters.
 */
export type RowListInput = Merge<
  Merge<RowRawFilters, RowListQuery>,
  RowViewerSignals
>

/**
 * Cap of kanban rows, which does not paginate.
 *
 * The column cannot truncate, so the kanban reads everything; without a cap, `limit: 0` in the
 * driver is "no limit" and a large table came whole, with populate, in a
 * single request (F4-12). 10 thousand cards already exceed what the screen draws; above
 * that `meta.total` stays real and says records were left out.
 */
export const KANBAN_ROW_MAX = 10_000

/**
 * A page still without the reader projection, with the table and the hidden field
 * cut the query used: the use-case projects with both.
 */
export type RowListPage = Merge<
  Paginated<Row>,
  { readonly table: Table; readonly hidden: Set<string> }
>

/** Why the listing did not happen. A fact, not an HTTP response. */
export const ROW_LIST_FAILURE = {
  /** The `slug` table does not exist or is in the trash. */
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
  /** An `$in` filter went past the values cap. */
  FILTER_OVERFLOW: 'FILTER_OVERFLOW',
} as const

export type RowListFailure =
  | { readonly code: typeof ROW_LIST_FAILURE.TABLE_NOT_FOUND }
  | {
      readonly code: typeof ROW_LIST_FAILURE.FILTER_OVERFLOW
      readonly overflow: FilterOverflow
    }

/**
 * The paginated row listing as the screen sees it: read guard, forum private
 * channel, draft, `excludeLinked`, `?fields` projection, hidden field
 * cut in the predicate. Kanban ignores pagination: the column cannot
 * truncate. Returns the raw rows; the reader projection (masked password, the
 * response cut, the level below) belongs to the use-case, through
 * `RowProjectionService` (6.19).
 *
 * It lives here because the row `paginated` route and the MCP read tools
 * do the same listing, and before the MCP injected the route use-case
 * (feature importing feature). Returns the refusal reason; the translation lives in
 * `features/_shared.row-list`.
 */
@Service()
export default class RowListService {
  constructor(
    private readonly rowService: RowService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly nestedProjection: RowNestedProjectionService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly relationshipFk: RelationshipFkService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly tables: TableRepository,
    private readonly favorites: RowFavoriteRepository,
  ) {}

  /**
   * Query `skip`/`limit`. Kanban reads from the start up to `KANBAN_ROW_MAX`
   * (in the driver, `limit: 0` would be "no limit"); the rest paginates.
   */
  static window(
    fetchAll: boolean,
    page: number,
    perPage: number,
  ): { skip: number; limit: number } {
    if (fetchAll) return { skip: 0, limit: KANBAN_ROW_MAX }
    return { skip: (page - 1) * perPage, limit: perPage }
  }

  /** "Favoritos": only the ids the reader marked; a visitor has no mark. */
  private async favoritesQuery(
    input: RowListInput,
    tableId: string,
  ): Promise<QueryFilter | null> {
    if (!input.favorites) return null
    let ids: string[] = []
    if (input.actorUserId)
      ids = await this.favorites.rowIdsOf(input.actorUserId, tableId)
    return { _id: { $in: ids } }
  }

  async paginate(
    input: RowListInput,
  ): Promise<Either<RowListFailure, RowListPage>> {
    const table = await this.tables.activeDetailBySlug(input.slug)

    if (!table) return left({ code: ROW_LIST_FAILURE.TABLE_NOT_FOUND })

    // Kanban groups the records into columns and does not paginate: reads everything up to
    // `KANBAN_ROW_MAX`, so the column does not truncate on a normal-use table.
    // The view belongs to the table document, not to the query; the caller does not
    // choose to ignore pagination. `perPage` is still validated.
    const fetchAll = table.style === TABLE_STYLE.KANBAN
    const { skip, limit } = RowListService.window(
      fetchAll,
      input.page,
      input.perPage,
    )

    let draftQuery: QueryFilter | null = null
    if (input.excludeDrafts) draftQuery = { status: { $ne: ROW_STATUS.DRAFT } }

    // Guard, forum private channel and draft: the decision is per row, so
    // it goes in as a query fragment. Without the channel the listing returned the channel,
    // `membros` and the whole `mensagens` group with a padlock on top.
    const guardQueryArg = await this.rowAccessGuard.composeVisibleListQuery({
      table,
      actorUserId: input.actorUserId,
      extra: [draftQuery, await this.favoritesQuery(input, table._id)],
    })

    // excludeLinked filter: hides already linked records (autocomplete 1:1/N:N).
    let excludeIds: string[] | undefined
    if (input.excludeLinked && input.relationshipId && input.excludeSide) {
      const definition = await this.definitions.findActiveDocument(
        input.relationshipId,
      )
      if (definition) {
        excludeIds = await this.relationshipFk.findOccupiedIds(
          definition,
          input.excludeSide,
          input.excludeForRecordId,
        )
      }
    }

    // Self-relationship: removes the edited record itself from the candidates.
    // In a relationship with another table it is a no-op (the _id does not appear in the list).
    if (input.excludeSelfId) {
      if (excludeIds) excludeIds.push(input.excludeSelfId)
      else excludeIds = [input.excludeSelfId]
    }

    // Opt-in projection (`?fields=a,b,c`): without it the listing read and populated
    // every field at depth 3 even when the view drew
    // half a dozen, and the kanban (which fetches everything) weighed megabytes per request.
    // Unknown slugs are discarded;
    // if nothing remains, falls back to the default behavior (all fields) instead of
    // returning empty rows.
    let fieldSlugs: string[] | undefined
    if (input.fields) {
      const known = new Set((table.fields ?? []).map((field) => field.slug))
      const requested = input.fields
        .split(',')
        .map((slug) => slug.trim())
        .filter((slug) => known.has(slug))
      if (requested.length > 0) fieldSlugs = requested
    }

    // Before the query, not after: `hiddenSlugs` stopped being only a response
    // cut and becomes a predicate cut. While it was computed down
    // here, `?<slug-oculto>=a` filtered and `meta.total` answered for it.
    const hiddenFields = await this.fieldVisibility.hiddenSlugs({
      fields: table.fields,
      context: 'list',
      userId: input.actorUserId,
      isOwner: input.isOwner,
      isAdministrator: input.isAdministrator,
    })
    // The group subfields the reader does not see leave the predicates too.
    const hiddenSubfields = await this.nestedProjection.hiddenGroupPaths({
      table,
      context: 'list',
      userId: input.actorUserId,
      isOwner: input.isOwner,
      isAdministrator: input.isAdministrator,
    })
    const hidden = new Set([...hiddenFields, ...hiddenSubfields])

    const overflow = await this.rowService.filterOverflow(table, input, hidden)
    if (overflow)
      return left({ code: ROW_LIST_FAILURE.FILTER_OVERFLOW, overflow })

    const rows = await this.rowService.findMany({
      table,
      rawFilters: input,
      skip,
      limit,
      guardQuery: guardQueryArg,
      excludeIds,
      hiddenSlugs: hidden,
      ...(fieldSlugs && { fieldSlugs }),
    })

    const total = await this.rowService.count(
      table,
      input,
      guardQueryArg,
      excludeIds,
      hidden,
    )

    let perPage = input.perPage
    // An empty table has no page of zero items: `perPage` 0 broke the
    // client page count.
    if (fetchAll && total > 0) perPage = Math.min(total, KANBAN_ROW_MAX)
    let page = input.page
    if (fetchAll) page = 1
    const meta = ResponseEnvelope.buildMeta(total, { page, perPage })
    // fetchAll brings everything in a single page.
    if (fetchAll) meta.lastPage = 1

    // The reader projection belongs to the use-case (`RowProjectionService.list`), with
    // the same `hidden` that filtered the query.
    return right({ meta, data: rows, table, hidden })
  }
}
