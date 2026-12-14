import type { Merge, UpdateConfigInput } from '@lowcodejs/shared'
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
export default class DocTranscriptionConfigUpdateUseCase {
  constructor(
    private readonly configService: DocTranscriptionConfigService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    input: Merge<UpdateConfigInput, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(input.locale)
    try {
      const ids = (input.documentTypes ?? []).map((dt) => dt.id)
      const uniqueIds = new Set(ids)
      if (ids.length !== uniqueIds.size) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.doc_duplicate_document_type_id'),
            'DUPLICATE_DOCUMENT_TYPE_ID',
          ),
        )
      }

      // The key is write-only (omitted = I did not touch it) and goes in the `X-Api-Key` header
      // to the `apiUrl`. Swapping only the address sent the stored key to the
      // new server, of whoever swapped it: the address only changes along with the key.
      const current = await this.configService.getOrCreate()
      // The first apiUrl over a stored key moves it too: requiring a stored
      // apiUrl let any new address receive the key.
      const movesEndpoint =
        input.apiUrl !== undefined &&
        (input.apiUrl ?? null) !== (current.apiUrl ?? null)
      const resendsKey = Boolean(input.apiKey?.trim())
      if (movesEndpoint && current.apiKey && !resendsKey) {
        return left(
          HTTPException.UnprocessableEntity(
            t('ext_core.doc_secret_required_on_endpoint_change'),
            'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
            { apiKey: t('ext_core.doc_secret_required_on_endpoint_change') },
          ),
        )
      }

      const config = await this.configService.save({
        ...(input.apiUrl !== undefined && { apiUrl: input.apiUrl }),
        ...(input.apiKey !== undefined &&
          input.apiKey !== null &&
          input.apiKey.trim() !== '' && { apiKey: input.apiKey.trim() }),
        // Absent keeps the model; `null` or blank is "Padrão do servidor" and clears it.
        // Dropping the null like an absent field left no way back to the default (TOOL-07).
        ...(input.model !== undefined && {
          model: input.model?.trim() || null,
        }),
        ...(input.documentTypes !== undefined && {
          documentTypes: input.documentTypes.map((dt) => ({
            id: dt.id,
            name: dt.name,
            description: dt.description ?? null,
            responseFields: dt.responseFields,
          })),
        }),
      })

      // Same projection as the GET: the route that **stores** the credential cannot be the
      // one that hands it back.
      return right(this.configService.view(config))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[doc-transcription > update-config][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.doc_config_save_error'),
          'DOC_TRANSCRIPTION_CONFIG_ERROR',
        ),
      )
    }
  }
}
