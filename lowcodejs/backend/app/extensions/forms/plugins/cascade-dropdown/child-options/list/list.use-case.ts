import type { Actor, Field, Row, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { PaginationMeta } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Payload = {
  readonly sourceTableSlug: string
  readonly targetTableSlug: string
  readonly targetFieldId: string
  readonly page: number
  readonly perPage: number
  readonly parentValue?: string
  readonly search?: string
  /** Who is asking. It is what the row guard and the projection evaluate. */
  readonly actor: Actor
}

type Result = {
  data: Row[]
  meta: PaginationMeta
}

type Response = Either<HTTPException, Result>

@Service()
export default class CascadeDropdownChildOptionsListUseCase {
  constructor(
    private readonly query: CascadeDropdownQueryService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
    private readonly secrecy: RowSecrecyService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const config = await this.query.findUsableConfig(
        payload.targetTableSlug,
        payload.targetFieldId,
      )
      // A missing or disabled config is not an error: the field just does not cascade.
      if (!config || !config.enabled) return right(this.emptyPage(payload))

      if (config.sourceTableSlug !== payload.sourceTableSlug) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.source_table_mismatch'),
            'SOURCE_TABLE_MISMATCH',
          ),
        )
      }

      const sourceTable = await this.tables.activeDetailBySlug(
        payload.sourceTableSlug,
      )
      if (!sourceTable) {
        return left(
          HTTPException.NotFound(
            t('ext_forms.source_table_not_found'),
            'SOURCE_TABLE_NOT_FOUND',
          ),
        )
      }

      const childField = this.query.findFieldByIdOrSlug(
        sourceTable.fields,
        config.childFieldId,
        config.childFieldSlug,
      )

      // Filtering and sorting by the hidden child field is reading its value by
      // trial: `parentValue` becomes an oracle of "this row has this value".
      const hidden = await this.query.hiddenSlugsFor(
        sourceTable,
        payload.actor.id,
      )
      if (!childField || hidden.has(childField.slug)) {
        return right(this.emptyPage(payload))
      }

      const baseQuery = this.query.buildQueryFromConfig(sourceTable, config, {
        parentValue: payload.parentValue,
        search: payload.search,
        searchField: await this.labelField(
          payload,
          config,
          sourceTable,
          hidden,
        ),
      })

      // The route returned the **whole row** of the source table, without a row guard
      // and without field projection. Whoever could only see 3 rows paged and extracted the
      // whole table; and every field hidden by the binding came along. Both
      // guards of the regular row read hold here: it is a row read.
      // `composeVisibleListQuery`, and not `composeListQuery`: only the
      // former adds the private forum channel cut of the core listing, and
      // without it non-members read private channels and their messages.
      const mongoQuery =
        (await this.rowAccessGuard.composeVisibleListQuery({
          table: sourceTable,
          actorUserId: payload.actor.id,
          extra: [baseQuery],
        })) ?? {}

      const skip = (payload.page - 1) * payload.perPage
      const [rows, total] = await Promise.all([
        this.rows.findPlain(sourceTable, {
          filter: mongoQuery,
          skip,
          limit: payload.perPage,
          sort: { [childField.slug]: 1 },
        }),
        this.rows.count(sourceTable, mongoQuery),
      ])

      return right({
        // The raw read carries the stored bcrypt hash of PASSWORD fields; every
        // core row read masks it, and so does this one.
        data: rows.map((row) => {
          this.secrecy.maskRow(row, sourceTable)
          return this.fieldVisibility.project(row, hidden)
        }),
        // Through the helper: the paginated envelope has a single source, and this copy
        // diverged from it on an empty list (`lastPage: 0` against `1`).
        meta: ResponseEnvelope.buildMeta(total, payload),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[cascade-dropdown > child-options][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CASCADE_DROPDOWN_CHILD_OPTIONS_ERROR',
        ),
      )
    }
  }

  /**
   * The field that labels the option: the target field's `relationship.field`, read in the
   * source table. `search` looked in the child field, which is always a
   * relationship (the save only accepts that) and never text — and the search was
   * silently ignored. A field hidden from the actor is not searchable, for the same reason
   * as `parentValue`.
   */
  private async labelField(
    payload: Payload,
    config: CascadeDropdownConfig,
    sourceTable: Table,
    hidden: Set<string>,
  ): Promise<Field | undefined> {
    if (!payload.search) return undefined

    const targetTable = await this.tables.activeDetailBySlug(
      payload.targetTableSlug,
    )
    const targetField = this.query.findFieldByIdOrSlug(
      targetTable?.fields ?? [],
      config.targetFieldId,
      config.targetFieldSlug,
    )
    const label = targetField?.relationship?.field
    if (!label) return undefined

    const field = this.query.findFieldByIdOrSlug(
      sourceTable.fields,
      String(label._id),
      label.slug,
    )
    if (!field || hidden.has(field.slug)) return undefined
    return field
  }

  /** Without a cascade configuration the list is empty — it is not an error. */
  private emptyPage(payload: Pick<Payload, 'page' | 'perPage'>): Result {
    // Through the helper: the hand copy returned `lastPage: 0` on an empty list, where
    // the helper returns 1 — two shapes of the same envelope for the client.
    return { data: [], meta: ResponseEnvelope.buildMeta(0, payload) }
  }
}
