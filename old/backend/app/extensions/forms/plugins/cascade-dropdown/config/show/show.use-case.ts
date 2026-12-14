import type { Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<
  {
    readonly targetTableSlug: string
    readonly targetFieldId: string
  },
  WithLocale
>

type Response = Either<HTTPException, CascadeDropdownConfig | null>

@Service()
export default class CascadeDropdownConfigShowUseCase {
  constructor(
    private readonly query: CascadeDropdownQueryService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const config = await this.query.findUsableConfig(
        payload.targetTableSlug,
        payload.targetFieldId,
      )

      return right(config)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[cascade-dropdown > get-config][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CASCADE_DROPDOWN_GET_CONFIG_ERROR',
        ),
      )
    }
  }
}
