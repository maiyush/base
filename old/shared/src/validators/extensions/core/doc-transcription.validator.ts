import { z } from '../../../validator.js'

/** The value types a response field of a document type takes. */
export const DOC_RESPONSE_FIELD_TYPES = [
  'string',
  'date',
  'number',
  'boolean',
] as const

// Local on purpose: it accepts `_`, the core's `SLUG_REGEX` does not. Swapping would change the
// validation of already stored document type ids.
const SLUG_REGEX = /^[a-z0-9][a-z0-9-_]*$/

/** The schema pieces of the doc-transcription extension: Zod factories its validators share. */
export class DocTranscriptionSchemas {
  private static readonly responseField = () => {
    return z.object({
      key: z.string().min(1).max(255).regex(SLUG_REGEX),
      label: z.string().min(1).max(255),
      type: z.enum(DOC_RESPONSE_FIELD_TYPES),
    })
  }

  private static readonly documentType = () => {
    return z.object({
      id: z.string().min(1).max(255).regex(SLUG_REGEX),
      name: z.string().min(1).max(255),
      description: z.string().max(2048).nullable().optional(),
      responseFields: z.array(DocTranscriptionSchemas.responseField()).min(1),
    })
  }

  static readonly updateConfig = () => {
    return {
      apiUrl: z.url().max(2048).nullable().optional(),
      apiKey: z.string().max(255).nullable().optional(),
      model: z.string().max(255).nullable().optional(),
      documentTypes: z.array(DocTranscriptionSchemas.documentType()).optional(),
    }
  }
}

export type UpdateConfigInput = z.infer<
  typeof DocTranscriptionUpdateConfigValidator
>

export const DocTranscriptionTranscribeValidator = z.object({
  documentTypeId: z.string().min(1).max(255),
})

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const DocTranscriptionUpdateConfigValidator = z.object(
  DocTranscriptionSchemas.updateConfig(),
)
