import { ModelRegistry } from '#core/define-model'
import {
  DOC_RESPONSE_FIELD_TYPES,
  type DocTranscriptionConfig,
} from '#extensions/core/tools/doc-transcription/doc-transcription.types'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const DOC_TRANSCRIPTION_CONFIG_MODEL =
  ModelRegistry.defineModel<DocTranscriptionConfig>({
    name: 'DocTranscriptionConfig',
    collection: 'doc_transcription_config',
    scoped: true,
    softDelete: false,
    idKind: 'string',
    fields: {
      apiUrl: { kind: 'string', default: null },
      apiKey: { kind: 'string', default: null },
      model: { kind: 'string', default: null },
      documentTypes: {
        kind: 'array',
        of: {
          kind: 'subdocument',
          fields: {
            id: { kind: 'string', required: true },
            name: { kind: 'string', required: true },
            description: { kind: 'string', default: null },
            responseFields: {
              kind: 'array',
              of: {
                kind: 'subdocument',
                fields: {
                  key: { kind: 'string', required: true },
                  label: { kind: 'string', required: true },
                  type: {
                    kind: 'string',
                    default: 'string',
                    enum: [...DOC_RESPONSE_FIELD_TYPES],
                  },
                },
              },
              default: [],
            },
          },
        },
        default: [],
      },
    },
    indexes: [{ keys: { workspace: 1 } }],
  })
