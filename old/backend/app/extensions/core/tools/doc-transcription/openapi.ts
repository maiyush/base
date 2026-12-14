import type { FeatureResponse } from '#core/openapi/types'
import { DOC_TRANSCRIPTION_CONFIG_MODEL } from '#extensions/core/tools/doc-transcription/models/doc-transcription-config'

export default {
  'core/tools/doc-transcription': {
    model: DOC_TRANSCRIPTION_CONFIG_MODEL,
    // The external API credential does not enter the published contract, and the
    // boolean goes in its place: see `DocTranscriptionConfigView`.
    omit: ['apiKey'],
    fields: { apiKeyConfigured: { type: 'boolean' } },
  },
} satisfies Record<string, FeatureResponse>
