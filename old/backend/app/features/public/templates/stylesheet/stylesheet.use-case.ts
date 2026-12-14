import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  PublicTemplateStylesheetPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { templateNotFoundException } from '#features/public/templates/_shared.template-refusal'
import I18nService from '#services/i18n/i18n.service'
import { TemplateContract } from '#services/template/template.contract'

type Response = Either<HTTPException, string>
type Payload = Merge<
  Readonly<PublicTemplateStylesheetPayload['params']>,
  WithLocale
>

@Service()
export default class PublicTemplateStylesheetUseCase {
  constructor(
    private readonly templates: TemplateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const entry = await this.templates.find(payload.id)
      if (!entry) return left(templateNotFoundException(t))

      return right(entry.stylesheet)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[public/templates > stylesheet][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.templates_error'),
          'PUBLIC_TEMPLATE_STYLESHEET_ERROR',
        ),
      )
    }
  }
}
