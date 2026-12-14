import { DOC_RESPONSE_FIELD_TYPES as RESPONSE_FIELD_TYPES } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
/**
 * The `type` is written as a union of literals, and not derived from the list: the
 * OpenAPI generator reads the type through the AST and does not resolve `typeof CONST` (the
 * response enum would vanish). The list is the validator's (`@lowcodejs/shared`), the source of
 * the model too, and `satisfies` prevents it from leaving the type.
 */
export type DocResponseField = {
  key: string
  label: string
  type: 'string' | 'date' | 'number' | 'boolean'
}

export const DOC_RESPONSE_FIELD_TYPES =
  RESPONSE_FIELD_TYPES satisfies readonly DocResponseField['type'][]

export type DocumentType = {
  id: string
  name: string
  description: string | null
  responseFields: DocResponseField[]
}

export type DocTranscriptionConfig = {
  apiUrl: string | null
  apiKey: string | null
  model: string | null
  documentTypes: DocumentType[]
}

/**
 * What goes out through the API. **Without the `apiKey`**, and with a boolean in its place.
 *
 * The config keeps the credential of an external API, and the tool's three routes
 * answer to MASTER **and ADMINISTRATOR**. Returning it in the response
 * made it a secret any administrator read — and that the frontend SSR
 * also stamped into the HTML of the configuration screen.
 *
 * The boolean exists because the screen needs to tell "not configured" from
 * "configured, and I will not show it to you". Without it the empty field on the screen lies in
 * both directions. Writing is still a `PATCH` with the value: an empty or missing `apiKey`
 * preserves the stored one (see `update-config.use-case.ts`).
 */
export type DocTranscriptionConfigView = Merge<
  Omit<DocTranscriptionConfig, 'apiKey'>,
  { apiKeyConfigured: boolean }
>

export type TranscribeResult = {
  documentTypeId: string
  documentTypeName: string
  fields: Array<{
    key: string
    label: string
    type: DocResponseField['type']
    value: string | number | boolean | null
  }>
  raw: unknown
}
