import { FieldRules, RowValues } from '@lowcodejs/shared'
import { CategoryTree } from '@lowcodejs/shared'
import { FIELD_TYPE, TABLE_PERMISSION, TableOwnership } from '@lowcodejs/shared'
import type { Field, Table, QueryFilter, QueryValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { CascadeDropdownConfigRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import FieldFilterService from '#services/field-filter/field-filter.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowQueryService from '#services/row-query/row-query.service'

import {
  CASCADE_FIELD_TYPE,
  CASCADE_MAX_OPTION_VALUES,
} from './cascade-dropdown.types'
import type {
  CascadeDropdownConfig,
  CascadeDropdownFilter,
} from './cascade-dropdown.types'

export type CascadeQueryOptions = {
  parentValue?: string
  search?: string
  /**
   * Where `search` looks: the text field that gives the option label (the
   * `relationship.field` of the target field). Missing or non-textual, `search`
   * does not filter.
   */
  searchField?: Field
}

/**
 * Reading of the dynamic collections from a cascade config: builds the
 * mongo query, resolves the table's model and translates a raw value into a label.
 */
@Service()
export default class CascadeDropdownQueryService {
  constructor(
    private readonly configService: CascadeDropdownConfigRepository,
    private readonly rows: RowRepository,
    private readonly rowQuery: RowQueryService,
    private readonly fieldFilter: FieldFilterService,
    private readonly dateService: DateContract,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly fieldVisibility: FieldVisibilityService,
  ) {}

  /**
   * Do parent and filter point to the **same** related table? It requires both
   * sides: without a related table on one of them the cascade has nothing to
   * filter by.
   *
   * The question was written on both sides and diverged: the write
   * (`save-config`) only failed when **both** had a table and they
   * differed, the read (`findUsableConfig`) also failed when either one was
   * missing. A config saved with 200 came back `null` on the read and the field did not
   * cascade, with no error anywhere.
   */
  relationshipTablesMatch(parentField: Field, childField: Field): boolean {
    const parentTable = parentField.relationship?.table?.slug
    const childTable = childField.relationship?.table?.slug

    if (!parentTable || !childTable) return false

    return parentTable === childTable
  }

  fieldId(field: Field): string {
    return String(field._id)
  }

  /** The front sends an id; old configs only have the slug. Accepts both. */
  findFieldByIdOrSlug(
    fields: Field[],
    id: string,
    slug: string,
  ): Field | undefined {
    return fields.find(
      (field) => this.fieldId(field) === id || field.slug === slug,
    )
  }

  compactString(value: unknown): string {
    const number = RowValues.numberOrNull(value)
    if (number !== null) return String(number)
    return (ObjectIds.idOfOrNull(value) ?? '').trim()
  }

  /** Flattens a scalar value or array into an array of non-empty strings. */
  toValueArray(value: unknown): string[] {
    return RowValues.itemsOf(value)
      .map((item) => this.compactString(item))
      .filter(Boolean)
  }

  private buildEmptyQuery(operator: 'is_empty' | 'is_not_empty'): QueryValue {
    const empty = this.fieldFilter.empty('text')
    if (operator === 'is_empty') return empty
    return { $nin: empty.$in }
  }

  buildFieldCondition(
    field: Field,
    filter: Pick<
      CascadeDropdownFilter,
      'operator' | 'value' | 'values' | 'dateStart' | 'dateEnd'
    >,
  ): QueryValue {
    // Copy: `filter.values` is the array of the config read from the database. The direct
    // `push` into it piled up the `value` on each call on the same object.
    const values: string[] = [...filter.values]
    if (filter.value) values.push(filter.value)

    if (filter.operator === 'is_empty' || filter.operator === 'is_not_empty') {
      return this.buildEmptyQuery(filter.operator)
    }

    if (CASCADE_FIELD_TYPE[field.type].text && filter.operator === 'contains') {
      return {
        $regex: this.rowQuery.normalize(filter.value ?? ''),
        $options: 'i',
      }
    }

    if (filter.operator === 'date_between') {
      const range: { $gte?: Date; $lte?: Date } = {}
      if (filter.dateStart) {
        range.$gte = this.dateService.startOfDay(filter.dateStart)
      }
      if (filter.dateEnd) {
        range.$lte = this.dateService.endOfDay(filter.dateEnd)
      }
      return range
    }

    if (CASCADE_FIELD_TYPE[field.type].multiValue) {
      if (filter.operator === 'not_equals') return { $nin: values }
      return { $in: values }
    }

    if (filter.operator === 'not_equals') return { $ne: filter.value }
    return filter.value
  }

  buildQueryFromConfig(
    table: Table,
    config: CascadeDropdownConfig,
    options?: CascadeQueryOptions,
  ): QueryFilter {
    // The row's trash is `trashedAt`, not `trashed`: the old predicate
    // matched everything (a key that never existed) and returned a deleted record.
    const query: QueryFilter = { trashedAt: null }
    const fields = table.fields ?? []

    for (const filter of config.filters ?? []) {
      const field = this.findFieldByIdOrSlug(
        fields,
        filter.fieldId,
        filter.fieldSlug,
      )
      if (!field || field.trashed) continue
      query[field.slug] = this.buildFieldCondition(field, filter)
    }

    if (options?.parentValue) {
      const filterField = this.findFieldByIdOrSlug(
        fields,
        config.childFieldId,
        config.childFieldSlug,
      )
      if (filterField) {
        if (CASCADE_FIELD_TYPE[filterField.type].multiValue) {
          query[filterField.slug] = { $in: [options.parentValue] }
        } else {
          query[filterField.slug] = options.parentValue
        }
      }
    }

    if (
      options?.search &&
      options.searchField &&
      CASCADE_FIELD_TYPE[options.searchField.type].text
    ) {
      query[options.searchField.slug] = {
        $regex: this.rowQuery.normalize(options.search),
        $options: 'i',
      }
    }

    return query
  }

  /** Label of a DROPDOWN/CATEGORY option; returns the value itself if not found. */
  getConfiguredOptionLabel(field: Field, value: string): string {
    if (field.type === FIELD_TYPE.DROPDOWN) {
      return field.dropdown?.find((item) => item.id === value)?.label ?? value
    }

    if (field.type === FIELD_TYPE.CATEGORY) {
      const item = CategoryTree.find(
        field.category ?? [],
        (node) => node.id === value,
      )
      if (item) return item.label
    }

    return value
  }

  /** The table's hidden slugs for the actor in the `list` context. */
  async hiddenSlugsFor(table: Table, userId: string): Promise<Set<string>> {
    return this.fieldVisibility.hiddenSlugs({
      fields: table.fields ?? [],
      // `list`: what comes out of here is a list of options, not the row detail.
      context: 'list',
      userId,
      // `owner` arrives hydrated: the object's `toString()` never matched the id.
      isOwner: TableOwnership.ownerId(table) === userId,
    })
  }

  /**
   * Labels of a RELATIONSHIP field, reading the related table **as the
   * actor**: without VIEW_TABLE/VIEW_ROW on it, with the display field hidden or
   * with the row outside the guard, the map does not bring the label (the option comes out with the id).
   */
  async getRelationshipOptionLabels(
    field: Field,
    values: string[],
    userId: string,
  ): Promise<Map<string, string>> {
    const labels = new Map<string, string>()
    const relationshipTableSlug = field.relationship?.table?.slug
    const relationshipFieldSlug = field.relationship?.field?.slug

    if (
      !relationshipTableSlug ||
      !relationshipFieldSlug ||
      values.length === 0
    ) {
      return labels
    }

    const relationshipTable = await this.tables.activeDetailBySlug(
      relationshipTableSlug,
    )
    if (!relationshipTable) return labels

    // The related table is not the route's: `TableAccessMiddleware` only
    // covered the source. Without these guards the label was the read of a field of
    // any row of a table the actor does not see. Without access, the options
    // come out with the raw value (the id), which the actor already had.
    const allowed = await this.canReadRows(relationshipTable, userId)
    if (!allowed) return labels

    const hidden = await this.hiddenSlugsFor(relationshipTable, userId)
    if (hidden.has(relationshipFieldSlug)) return labels

    // A PASSWORD display field would hand out its bcrypt hash as the label;
    // the core relationship builder skips it as a label candidate too.
    // The options fall back to the id.
    const labelField = (relationshipTable.fields ?? []).find(
      (candidate) => candidate.slug === relationshipFieldSlug,
    )
    if (labelField && FieldRules.isPasswordField(labelField)) return labels

    // Row guard and private forum channel, like the listing.
    const query =
      (await this.rowAccessGuard.composeVisibleListQuery({
        table: relationshipTable,
        actorUserId: userId,
        // Ceiling of the `$in`: the list comes from a `distinct` over the source table.
        extra: [{ _id: { $in: values.slice(0, CASCADE_MAX_OPTION_VALUES) } }],
      })) ?? {}

    const rows = await this.rows.findPlain(relationshipTable, {
      filter: query,
      limit: CASCADE_MAX_OPTION_VALUES,
    })

    for (const row of rows) {
      labels.set(
        String(row._id),
        this.compactString(row[relationshipFieldSlug]),
      )
    }

    return labels
  }

  /** VIEW_TABLE and VIEW_ROW on the table, through the same decision as the route. */
  private async canReadRows(table: Table, userId: string): Promise<boolean> {
    for (const requiredPermission of [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
    ]) {
      const access = await this.permission.accessToTableId({
        tableId: String(table._id),
        requiredPermission,
        userId,
        httpMethod: 'GET',
      })
      if (access.isLeft()) return false
    }
    return true
  }

  /**
   * A config that is stored **and** still coherent with the current schema of both tables.
   * `null` when any referenced field vanished, went to the trash, became
   * native, changed type or stopped pointing to the same table.
   *
   * The names are misleading: `targetField` and `parentField` are fields of the
   * **target** table (the form); `childField` is a field of the **source** table. Looking for the
   * `parentField` in the source finds nothing (it was the `[]` of `parent-options`).
   */
  async findUsableConfig(
    targetTableSlug: string,
    targetFieldId: string,
  ): Promise<CascadeDropdownConfig | null> {
    const config = await this.configService.findByTarget(
      targetTableSlug,
      targetFieldId,
    )
    if (!config) return null

    const [targetTable, sourceTable] = await Promise.all([
      this.tables.activeDetailBySlug(targetTableSlug),
      // By id: the stored slug goes stale when the source table is renamed.
      this.tables.activeDetail(config.sourceTableId),
    ])
    if (!targetTable || !sourceTable) return null

    const targetField = this.findFieldByIdOrSlug(
      targetTable.fields,
      config.targetFieldId,
      config.targetFieldSlug,
    )
    const parentField = this.findFieldByIdOrSlug(
      targetTable.fields,
      config.parentFieldId,
      config.parentFieldSlug,
    )
    const childField = this.findFieldByIdOrSlug(
      sourceTable.fields,
      config.childFieldId,
      config.childFieldSlug,
    )

    if (!targetField || !parentField || !childField) return null

    const usable = [targetField, parentField, childField].every(
      (field) =>
        !field.trashed &&
        !field.native &&
        field.type === FIELD_TYPE.RELATIONSHIP,
    )
    if (!usable) return null

    if (targetField.relationship?.table?.slug !== config.sourceTableSlug) {
      return null
    }

    if (!this.relationshipTablesMatch(parentField, childField)) return null

    return config
  }
}
