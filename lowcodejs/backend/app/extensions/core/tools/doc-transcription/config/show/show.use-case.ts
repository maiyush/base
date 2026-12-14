import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import DocTranscriptionConfigService from '#extensions/core/tools/doc-transcription/doc-transcription-config.service'
import type { DocTranscriptionConfigView } from '#extensions/core/tools/doc-transcription/doc-transcription.types'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, DocTranscriptionConfigView>

@Service()
export default class DocTranscriptionConfigShowUseCase {
  constructor(
    private readonly configService: DocTranscriptionConfigService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const config = await this.configService.getOrCreate()
      // The `apiKey` does not leave here: see `view`.
      return right(this.configService.view(config))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[doc-transcription > get-config][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'DOC_TRANSCRIPTION_GET_CONFIG_ERROR',
        ),
      )
    }
  }
}
