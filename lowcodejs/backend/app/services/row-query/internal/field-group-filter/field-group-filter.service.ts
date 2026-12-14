import { FieldRules, ROW_FILTER } from '@lowcodejs/shared'
import {
  MaskedText,
  left,
  right,
  FIELD_FORMAT,
  FIELD_TYPE,
  TableFields,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  GroupConfiguration,
  QueryFilter,
  RowRawFilters,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import FieldFilterService from '#services/field-filter/field-filter.service'
import {
  FIELD_FILTER_KIND,
  type FilterOverflow,
  type TextFilter,
} from '#services/field-filter/field-filter.service'

@Service()
export default class FieldGroupFilterService {
  constructor(private readonly fieldFilter: FieldFilterService) {}

  buildFilter(
    payload: RowRawFilters,
    fields: Field[],
    groups?: GroupConfiguration[],
  ): Either<FilterOverflow, QueryFilter> {
    const filter: QueryFilter = {}

    const hasFieldGroupQuery = fields.some((f) => {
      if (f.type !== FIELD_TYPE.FIELD_GROUP) return false
      const groupPrefix = f.slug.concat('-')
      return Object.keys(payload).some((key) => key.startsWith(groupPrefix))
    })

    if (!hasFieldGroupQuery || !groups) return right(filter)

    for (const { field, groupField } of this.predicateFields(fields, groups)) {
      const payloadKey = `${field.slug}-${groupField.slug}`
      const embeddedPath = `${field.slug}.${groupField.slug}`

      const kind = FIELD_FILTER_KIND[groupField.type]

      // "Vazio" on a subfield: the group item without a value, or the row
      // without the group, not only the group without items.
      if (
        kind === 'date' &&
        payload[`${payloadKey}${ROW_FILTER.DATE_EMPTY_SUFFIX}`] ===
          ROW_FILTER.DATE_EMPTY
      ) {
        filter[embeddedPath] = this.fieldFilter.empty('scalar')
        continue
      }

      if (!(payloadKey in payload)) continue

      if (kind === 'text' && payload[payloadKey] === ROW_FILTER.EMPTY) {
        filter[embeddedPath] = this.fieldFilter.empty('text')
        continue
      }

      if (kind === 'text') {
        filter[embeddedPath] = this.textFilter(groupField, payload[payloadKey])
      }

      // `relationship` together with `ref`: inside a group there is no link to
      // resolve, only the `$in` of the id stored in the embedded. A branch inherited from the
      // legacy -- RELATIONSHIP no longer exists inside a group (see
      // `buildPopulate`).
      if (kind === 'ref' || kind === 'relationship') {
        const refIn = this.fieldFilter.refIn(payload[payloadKey])
        if (refIn.isLeft()) return left(refIn.value)
        filter[embeddedPath] = refIn.value
      }

      if (kind === 'date') {
        const dateFilter = this.fieldFilter.dateRange(
          payload[`${payloadKey}-initial`],
          payload[`${payloadKey}-final`],
        )

        if (dateFilter) filter[embeddedPath] = dateFilter
      }
    }

    return right(filter)
  }

  buildSearch(
    search: string,
    fields: Field[],
    groups?: GroupConfiguration[],
  ): QueryFilter[] {
    const searchQuery: QueryFilter[] = []

    if (!groups) return searchQuery

    for (const { field, groupField } of this.predicateFields(fields, groups)) {
      if (FIELD_FILTER_KIND[groupField.type] === 'text') {
        const embeddedPath = `${field.slug}.${groupField.slug}`
        searchQuery.push({
          [embeddedPath]: this.textFilter(groupField, search),
        })
      }
    }

    return searchQuery
  }

  /**
   * Rich text matches only the text of a stored document (`richText`); CPF,
   * CNPJ and phone match the digits of the term (`masked`).
   */
  private textFilter(groupField: Field, value: unknown): TextFilter {
    if (groupField.format === FIELD_FORMAT.RICH_TEXT)
      return this.fieldFilter.richText(value)
    if (MaskedText.has(groupField.format)) return this.fieldFilter.masked(value)
    return this.fieldFilter.text(value)
  }

  /**
   * The subfields that may become a filter or search predicate: a password
   * subfield stores the bcrypt hash, and matching it was an oracle on the
   * hash (the `group/paginated` route already skipped it).
   */
  private *predicateFields(
    fields: Field[] | undefined,
    groups: GroupConfiguration[],
  ): Generator<{ field: Field; groupField: Field }> {
    for (const entry of TableFields.groupSubfields(fields, groups)) {
      if (!FieldRules.isPasswordField(entry.groupField)) yield entry
    }
  }
}
