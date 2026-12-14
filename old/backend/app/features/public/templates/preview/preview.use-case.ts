import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  PublicTemplatePreviewPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { templateNotFoundException } from '#features/public/templates/_shared.template-refusal'
import I18nService from '#services/i18n/i18n.service'
import type { TemplateAsset } from '#services/template/template.contract'
import { TemplateContract } from '#services/template/template.contract'

type Response = Either<HTTPException, TemplateAsset>
type Payload = Merge<
  Readonly<PublicTemplatePreviewPayload['params']>,
  WithLocale
>

@Service()
export default class PublicTemplatePreviewUseCase {
  constructor(
    private readonly templates: TemplateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const entry = await this.templates.find(payload.id)
      if (!entry?.manifest.preview) return left(templateNotFoundException(t))

      const asset = await this.templates.asset(
        payload.id,
        entry.manifest.preview,
      )
      if (!asset) return left(templateNotFoundException(t))

      return right(asset)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[public/templates > preview][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.templates_error'),
          'PUBLIC_TEMPLATE_PREVIEW_ERROR',
        ),
      )
    }
  }
}
