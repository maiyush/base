import type { Actor } from '@lowcodejs/shared'
import { FIELD_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import { CASCADE_MAX_OPTION_VALUES } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import type { CascadeDropdownOption } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

type Payload = {
  readonly sourceTableSlug: string
  readonly targetTableSlug: string
  readonly targetFieldId: string
  readonly search?: string
  /** Who is asking: row guard and projection of the source and of the related one. */
  readonly actor: Actor
}

type Response = Either<HTTPException, CascadeDropdownOption[]>

@Service()
export default class CascadeDropdownParentOptionsListUseCase {
  constructor(
    private readonly query: CascadeDropdownQueryService,
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
    private readonly rowAccessGuard: RowAccessGuardService,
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
      if (!config || !config.enabled) return right([])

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

      // The parent options are the values the **child** field (in the source) carries:
      // the parent lives in the target table, and looking for it among the source's fields never
      // found it -- the route answered `[]` for every valid config.
      const childField = this.query.findFieldByIdOrSlug(
        sourceTable.fields,
        config.childFieldId,
        config.childFieldSlug,
      )
      if (!childField) return right([])

      // A child field hidden from the actor: its `distinct` is the read of the hidden
      // value, one option at a time.
      const hidden = await this.query.hiddenSlugsFor(
        sourceTable,
        payload.actor.id,
      )
      if (hidden.has(childField.slug)) return right([])

      // A row read of the source: the row guard and the private forum channel
      // hold, as in child-options.
      const query =
        (await this.rowAccessGuard.composeVisibleListQuery({
          table: sourceTable,
          actorUserId: payload.actor.id,
          extra: [this.query.buildQueryFromConfig(sourceTable, config)],
        })) ?? {}

      const rawValues = await this.rows.distinctValues(
        sourceTable,
        childField.slug,
        query,
      )

      const seen = new Set<string>()
      const values: string[] = []
      // The source's `distinct` has no ceiling of its own: without this stop, a large
      // table returns the whole column and still sends everything to the labels'
      // `$in`.
      for (const rawValue of rawValues) {
        if (values.length >= CASCADE_MAX_OPTION_VALUES) break
        for (const value of this.query.toValueArray(rawValue)) {
          if (values.length >= CASCADE_MAX_OPTION_VALUES) break
          if (seen.has(value)) continue
          seen.add(value)
          values.push(value)
        }
      }

      let relationshipLabels = new Map<string, string>()
      if (childField.type === FIELD_TYPE.RELATIONSHIP) {
        relationshipLabels = await this.query.getRelationshipOptionLabels(
          childField,
          values,
          payload.actor.id,
        )
      }

      const options: CascadeDropdownOption[] = []
      for (const value of values) {
        const label =
          relationshipLabels.get(value) ??
          this.query.getConfiguredOptionLabel(childField, value)
        if (
          payload.search &&
          !label.toLowerCase().includes(payload.search.toLowerCase())
        ) {
          continue
        }
        options.push({ value, label })
      }

      options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
      return right(options)
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[cascade-dropdown > parent-options][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CASCADE_DROPDOWN_PARENT_OPTIONS_ERROR',
        ),
      )
    }
  }
}
