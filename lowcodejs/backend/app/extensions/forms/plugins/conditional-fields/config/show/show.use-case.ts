import type { Table, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, ConditionalFieldsConfig>

@Service()
export default class ConditionalFieldsConfigShowUseCase {
  constructor(
    private readonly configs: ConditionalFieldsConfigRepository,
    private readonly i18n: I18nService,
  ) {}

  /** The whole config, for the edit screen. Requires `UPDATE_TABLE`. */
  async execute(table: Merge<Table, WithLocale>): Promise<Response> {
    const t = this.i18n.translator(table.locale)
    try {
      const config = await this.configs.findByTable(
        table._id.toString(),
        table.slug,
      )

      return right(config)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[conditional-fields > get-config][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CONDITIONAL_FIELDS_GET_CONFIG_ERROR',
        ),
      )
    }
  }
}
