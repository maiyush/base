import {
  CATEGORY_FILTER,
  FieldRules,
  NUMERIC_FIELD_FORMATS,
  OBJECT_ID_REGEX,
  ROW_FILTER,
} from '@lowcodejs/shared'
import {
  MaskedText,
  left,
  right,
  FIELD_FORMAT,
  FIELD_TYPE,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  GroupConfiguration,
  QueryFilter,
  RowRawFilters,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { RowRepository } from '#repositories/row/row.repository'
import type { RowSort, RowTable } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import FieldFilterService from '#services/field-filter/field-filter.service'
import {
  FILTER_MAX_IN_VALUES,
  FIELD_FILTER_KIND,
  type FilterOverflow,
} from '#services/field-filter/field-filter.service'
import FieldGroupFilterService from '#services/row-query/internal/field-group-filter/field-group-filter.service'
import SearchService from '#services/search/search.service'

/** Paths every row has and that do not come from `table.fields` when the natives are missing. */
const NATIVE_SORT_PATHS: ReadonlySet<string> = new Set([
  '_id',
  'createdAt',
  'updatedAt',
  'creator',
  'updater',
  'status',
  'trashedAt',
  'sharedRowSlug',
])

@Service()
export default class RowQueryService {
  constructor(
    private readonly fieldGroup: FieldGroupFilterService,
    private readonly rows: RowRepository,
    private readonly search: SearchService,
    private readonly fieldFilter: FieldFilterService,
  ) {}

  normalize(search: string): string {
    return this.search.normalize(search)
  }

  /**
   * Fields that may become a predicate (filter, search, sorting) for the
   * requester. A field hidden by binding leaves here, and it leaves before the query
   * is built -- not only the response: `?<slug-oculto>=a` and
   * `?order-<slug-oculto>=asc` were an oracle through `meta.total`.
   */
  queryableFields(fields: Field[] | undefined, hidden?: Set<string>): Field[] {
    const all = fields ?? []
    if (!hidden || hidden.size === 0) return all
    return all.filter((field) => !hidden.has(field.slug))
  }

  /**
   * The groups with only the subfields that may become a predicate: a hidden
   * subfield comes in `hidden` as `<groupFieldSlug>.<subfieldSlug>`
   * (`RowNestedProjectionService.hiddenGroupPaths`).
   */
  queryableGroups(
    table: RowTable,
    hidden?: Set<string>,
  ): GroupConfiguration[] | undefined {
    if (!table.groups || !hidden || hidden.size === 0) return table.groups

    const hiddenBySlug = new Map<string, Set<string>>()
    for (const field of table.fields ?? []) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const groupSlug = field.group?.slug ?? field.slug
      const subfields = hiddenBySlug.get(groupSlug) ?? new Set<string>()
      for (const path of hidden) {
        const [owner, subfield] = path.split('.')
        if (owner === field.slug && subfield) subfields.add(subfield)
      }
      hiddenBySlug.set(groupSlug, subfields)
    }

    return table.groups.map((group) => {
      const subfields = hiddenBySlug.get(group.slug)
      if (!subfields || subfields.size === 0) return group
      return {
        ...group,
        fields: group.fields.filter((field) => !subfields.has(field.slug)),
      }
    })
  }

  /** The client filter that went past the `$in` cap, or `null`. */
  async filterOverflow(
    table: RowTable,
    rawFilters: RowRawFilters,
    hidden?: Set<string>,
  ): Promise<FilterOverflow | null> {
    const built = await this.build(
      rawFilters,
      this.queryableFields(table.fields, hidden),
      this.queryableGroups(table, hidden),
      table.slug,
    )
    if (built.isLeft()) return built.value
    return null
  }

  /**
   * The filter of a listing: the client query with the
   * row-access-guard fragment and the excluded ids, all in the same `$and` (the page and the
   * `meta.total` need the same cut, otherwise they diverge). The `$in` excess
   * was already answered by the use-case (`filterOverflow`); getting here with
   * it is a caller bug.
   */
  async scopedFilter(
    table: RowTable,
    scope: {
      readonly rawFilters?: RowRawFilters
      readonly hidden?: Set<string>
      readonly guardQuery?: QueryFilter
      readonly excludeIds?: string[]
    },
  ): Promise<QueryFilter> {
    const built = await this.build(
      scope.rawFilters ?? {},
      this.queryableFields(table.fields, scope.hidden),
      this.queryableGroups(table, scope.hidden),
      table.slug,
    )
    if (built.isLeft()) {
      throw new Error(
        `[row-query] filtro acima de ${built.value.max} valores sem checagem de filterOverflow (tabela ${table.slug})`,
      )
    }

    const parts: QueryFilter[] = [built.value]
    const { guardQuery, excludeIds } = scope
    if (guardQuery && Object.keys(guardQuery).length > 0) parts.push(guardQuery)
    if (excludeIds && excludeIds.length > 0) {
      parts.push({
        _id: { $nin: excludeIds.map((id) => ObjectIds.toObjectId(id)) },
      })
    }
    if (parts.length === 1) return built.value
    return { $and: parts }
  }

  /** The order of a listing, only by a field the requester sees. */
  sortFor(
    table: RowTable,
    rawFilters: RowRawFilters = {},
    hidden?: Set<string>,
  ): RowSort {
    return this.order(
      rawFilters,
      this.queryableFields(table.fields, hidden),
      table.order,
    )
  }

  /**
   * Opt-in projection (`?fields=`): the fields the view renders,
   * plus the natives, which are cheap and the UI depends on them. Without `fieldSlugs`,
   * `undefined` (all).
   */
  selectedFields(table: RowTable, fieldSlugs?: string[]): Field[] | undefined {
    if (!fieldSlugs) return undefined
    const wanted = new Set(fieldSlugs)
    return (table.fields ?? []).filter(
      (field) => wanted.has(field.slug) || field.native === true,
    )
  }

  /**
   * A list of ids from the query string, with a cap and a format. The cap is the same as
   * `refIn` (`FILTER_MAX_IN_VALUES`), but here the excess carries the slug: the
   * relationship message cites the field.
   *
   * Without the format test a non-hex id reaches the ObjectId path and becomes a
   * `CastError` — 500 for what is invalid client input. A value outside the
   * format matches nothing, so it leaves the list instead of bringing down the request.
   */
  private parseIdList(
    value: unknown,
    slug: string,
  ): Either<FilterOverflow, string[]> {
    const parts = String(value).split(',')

    if (parts.length > FILTER_MAX_IN_VALUES) {
      return left({ max: FILTER_MAX_IN_VALUES, slug })
    }

    return right(parts.filter((part) => OBJECT_ID_REGEX.test(part.trim())))
  }

  /**
   * "Vazio" of a RELATIONSHIP, alone or among selected ids (then an `$or`).
   * OWNS_FK filters the FK on the row itself (`atRow`); REVERSE/PIVOT leave out
   * the rows that have a link (`byId`).
   */
  private async emptyLinkFilter(
    field: Field,
    ids: string[],
  ): Promise<{ atRow?: QueryFilter; byId?: QueryFilter }> {
    const emptyFragment = await this.rows.emptyLinkFilter(field)
    if (!emptyFragment) {
      return { atRow: { $in: [...ids, ...this.fieldFilter.empty('list').$in] } }
    }
    if (ids.length === 0) return { byId: emptyFragment }
    const idsFragment = await this.rows.linkFilter(field, ids)
    return {
      byId: { $or: [emptyFragment, idsFragment ?? { _id: { $in: [] } }] },
    }
  }

  async build(
    {
      search,
      trashed,
      page: _page,
      perPage: _perPage,
      slug: _slug,
      public: _public,
      // Listing projection (`?fields=`), not a filter: without discarding here, a
      // table with a field slugged `fields` would filter by the projection itself.
      fields: _fields,
      ...payload
    }: RowRawFilters,
    fields: Field[] = [],
    groups?: GroupConfiguration[],
    _tableSlug?: string,
  ): Promise<Either<FilterOverflow, QueryFilter>> {
    let query: QueryFilter = {
      trashedAt: null,
    }

    if (trashed === 'true') {
      query = {
        trashedAt: { $ne: null },
      }
    }

    // Relationship filter fragments by subquery (REVERSE/PIVOT); they become
    // `{ _id: { $in } }` and are ANDed into the query (no path of their own on the row).
    const relationshipFilters: QueryFilter[] = []

    // A password field stores the bcrypt hash: as a predicate it was a
    // substring oracle on the hash (which rows match, `meta.total`), even with
    // the value masked in the response. It never filters nor searches.
    for (const field of fields.filter(
      (f) =>
        f.type !== FIELD_TYPE.FIELD_GROUP && !FieldRules.isPasswordField(f),
    )) {
      const slug = field.slug
      const kind = FIELD_FILTER_KIND[field.type]

      if (kind === 'text' && payload[slug] === ROW_FILTER.EMPTY) {
        query[slug] = this.fieldFilter.empty('text')
      } else if (kind === 'text' && payload[slug]) {
        // A TEXT_SHORT format that stores a number: the filter compares the value.
        let filter = this.fieldFilter.text(payload[slug])
        if (NUMERIC_FIELD_FORMATS.has(field.format ?? ''))
          filter = this.fieldFilter.number(payload[slug])
        if (field.format === FIELD_FORMAT.RICH_TEXT)
          filter = this.fieldFilter.richText(payload[slug])
        if (MaskedText.has(field.format))
          filter = this.fieldFilter.masked(payload[slug])
        query[slug] = filter
      }

      if (kind === 'relationship' && payload[slug]) {
        const parsed = this.parseIdList(payload[slug], slug)
        if (parsed.isLeft()) return left(parsed.value)
        const ids = parsed.value
        const wantsEmpty = String(payload[slug])
          .split(',')
          .includes(ROW_FILTER.EMPTY)
        if (wantsEmpty) {
          const emptyFilter = await this.emptyLinkFilter(field, ids)
          if (emptyFilter.atRow) query[slug] = emptyFilter.atRow
          if (emptyFilter.byId) relationshipFilters.push(emptyFilter.byId)
          continue
        }
        const fragment = await this.rows.linkFilter(field, ids)

        // OWNS_FK (null fragment): FK on the row itself, filters directly (the
        // collection cast converts to ObjectId by the shape). REVERSE/PIVOT:
        // subquery -> _id.
        if (!fragment) {
          query[slug] = { $in: ids }
        }
        if (fragment) {
          relationshipFilters.push(fragment)
        }
      }

      // CATEGORY: "Sem classificação" (`CATEGORY_FILTER.NONE`) and, with
      // `<slug>-subfolders=include`, the folder together with its subfolders.
      if (field.type === FIELD_TYPE.CATEGORY && payload[slug]) {
        const categoryIn = this.fieldFilter.categoryIn(
          payload[slug],
          field.category ?? [],
          payload[`${slug}-subfolders`] === CATEGORY_FILTER.SUBFOLDERS,
        )
        if (categoryIn.isLeft()) return left(categoryIn.value)
        query[slug] = categoryIn.value
      }

      if (
        kind === 'ref' &&
        field.type !== FIELD_TYPE.CATEGORY &&
        payload[slug]
      ) {
        const refIn = this.fieldFilter.refIn(payload[slug])
        if (refIn.isLeft()) return left(refIn.value)
        query[slug] = refIn.value
      }

      if (
        kind === 'date' &&
        payload[`${slug}${ROW_FILTER.DATE_EMPTY_SUFFIX}`] ===
          ROW_FILTER.DATE_EMPTY
      ) {
        query[slug] = this.fieldFilter.empty('scalar')
      } else if (kind === 'date') {
        const dateFilter = this.fieldFilter.dateRange(
          payload[`${slug}-initial`],
          payload[`${slug}-final`],
        )

        if (dateFilter) query[field.slug] = dateFilter
      }
    }

    // Filters on fields inside FIELD_GROUP (dot notation, embedded docs)
    // are built by the dedicated seam and merged into the main query.
    const groupFilter = this.fieldGroup.buildFilter(payload, fields, groups)
    if (groupFilter.isLeft()) return left(groupFilter.value)
    Object.assign(query, groupFilter.value)

    // ANDs the REVERSE/PIVOT filters (each one is a `{ _id: { $in } }`) preserving
    // `trashedAt` and the other predicates already built.
    if (relationshipFilters.length > 0) {
      query = {
        $and: [{ ...query }, ...relationshipFilters],
      }
    }

    if (search) {
      const searchStr = String(search)
      const searchQuery: QueryFilter[] = []

      for (const field of fields.filter(
        (f) =>
          f.type !== FIELD_TYPE.FIELD_GROUP &&
          !f.native &&
          !FieldRules.isPasswordField(f),
      )) {
        if (FIELD_FILTER_KIND[field.type] === 'text') {
          const slug = field.slug
          let filter = this.fieldFilter.text(searchStr)
          if (field.format === FIELD_FORMAT.RICH_TEXT)
            filter = this.fieldFilter.richText(searchStr)
          if (MaskedText.has(field.format))
            filter = this.fieldFilter.masked(searchStr)
          searchQuery.push({ [slug]: filter })
        }
      }

      searchQuery.push(
        ...this.fieldGroup.buildSearch(searchStr, fields, groups),
      )

      if (searchQuery.length > 0) {
        query = {
          $and: [{ ...query }, { $or: searchQuery }],
        }
      }
    }

    return right(query)
  }

  order(
    query: RowRawFilters,
    fields: Field[] = [],
    tableOrder?: { field: string; direction: 'asc' | 'desc' } | null,
  ): RowSort {
    const order: Record<string, 1 | -1> = {}

    // Only a scalar field sorts: a group is a list of subdocuments (on
    // Postgres, a child table) and the driver refuses `ORDER BY` on it with 501.
    // On Mongo sorting by a list was a no-op nobody saw.
    const sortable = new Set<string>()
    for (const col of fields) {
      if (!col?.type || !col.slug) continue
      if (col.type === FIELD_TYPE.FIELD_GROUP) continue
      sortable.add(col.slug)

      const queryKey = 'order-'.concat(col.slug)

      if (queryKey in query) {
        const sortValue = query[queryKey]?.toString()
        let direction: 1 | -1 = -1
        if (sortValue === 'asc') direction = 1
        order[col.slug] = direction
      }
    }

    // The table default order (`table.order.field`) is free text and nobody
    // erases it when the field leaves or is renamed: it only applies if it still resolves to
    // a sortable field or a native. A vanished field sorted by nothing on
    // Mongo; on Postgres it would bring down every listing of the table with 501.
    if (
      Object.keys(order).length === 0 &&
      tableOrder?.field &&
      (sortable.has(tableOrder.field) ||
        NATIVE_SORT_PATHS.has(tableOrder.field))
    ) {
      let direction: 1 | -1 = -1
      if (tableOrder.direction === 'asc') direction = 1
      order[tableOrder.field] = direction
    }

    // Tie-break by `_id`, always last. Without it, rows with the same
    // value in the sorted field (or no order requested) came out in whatever order the
    // database wanted -- Mongo does not guarantee the natural one, Postgres none --, and
    // pagination repeated or skipped a row between one page and the next. Without a
    // requested order, ascending `_id` applies, which is the insertion order the screen
    // already showed.
    if (order._id === undefined) {
      const directions = Object.values(order)
      order._id = directions[directions.length - 1] ?? 1
    }

    return order
  }
}
