import { left, right } from '@lowcodejs/shared'
import type { Either, TemplateSummary } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { Template } from '#domain/template/template.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import { TemplateContract } from '#services/template/template.contract'

type Response = Either<HTTPException, Array<TemplateSummary>>

@Service()
export default class AdministratorTemplateListUseCase {
  constructor(
    private readonly templates: TemplateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithActor): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const entries = await this.templates.list()

      return right(
        entries.map(({ manifest }) => {
          let previewUrl: string | null = null
          if (manifest.preview) previewUrl = `/templates/${manifest.id}/preview`

          return {
            id: manifest.id,
            name: manifest.name,
            version: manifest.version,
            author: manifest.author,
            description: manifest.description,
            previewUrl,
            customizable: manifest.customizable,
            fonts: Template.fontFamilies(manifest),
          }
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/templates > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.templates_error'),
          'ADMINISTRATOR_TEMPLATE_LIST_ERROR',
        ),
      )
    }
  }
}
