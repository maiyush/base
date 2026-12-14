import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { formatFileSize } from '#/lib/br-number'
import { FIELD_TYPE } from '#/lib/entity'
import { pickLabelField } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  Infer,
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'
import { requiredText, z } from '@lowcodejs/shared'

/**
 * The file batch modal form; the body is `WorkspaceFileBatchCommitValidator`,
 * without its `batchId` (screen state, not a typed field). `key` is the stable
 * row key and does not travel to the API.
 */
export const WorkspaceFileBatchFormValidator = z.object({
  titleFieldId: requiredText(),
  fileFieldId: requiredText(),
  entries: z
    .array(
      z.object({
        key: FormSchema.text(),
        path: FormSchema.nullableText(1024),
        storage: FormSchema.nullableText(),
        name: requiredText(),
        title: requiredText(),
      }),
    )
    .min(1),
})

export type FileBatchFormValues = Infer<typeof WorkspaceFileBatchFormValidator>

/** Field types that accept the file title. Pair of the backend. */
const TITLE_FIELD_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
]

/** The text fields that can receive the file name. */
export function titleFieldOptions(
  table: WorkspaceTableShowResponse,
): Array<WorkspaceFieldShowResponse> {
  return (table.fields ?? []).filter(
    (field) =>
      !field.trashed && !field.native && TITLE_FIELD_TYPES.includes(field.type),
  )
}

/** The table attachment fields. Without any, the feature does not exist. */
export function fileFieldOptions(
  table: WorkspaceTableShowResponse,
): Array<WorkspaceFieldShowResponse> {
  return (table.fields ?? []).filter(
    (field) => !field.trashed && field.type === FIELD_TYPE.FILE,
  )
}

/**
 * Does the table accept the batch upload?
 *
 * It needs an attachment field — it is what the card asks for — and a text field
 * for the file name.
 */
export function acceptsFileBatch(
  table: WorkspaceTableShowResponse | null | undefined,
): boolean {
  if (!table) return false
  if (fileFieldOptions(table).length === 0) return false
  return titleFieldOptions(table).length > 0
}

/**
 * The proposed title field: the one configured in the table options, resolved
 * through the same ladder as the backend.
 */
export function defaultTitleFieldId(table: WorkspaceTableShowResponse): string {
  const options = titleFieldOptions(table)
  const picked = pickLabelField(table)

  const isUsable = options.some((field) => field._id === picked.id)
  if (isUsable) return picked.id

  return options[0]?._id ?? ''
}

export function defaultFileFieldId(table: WorkspaceTableShowResponse): string {
  return fileFieldOptions(table)[0]?._id ?? ''
}

/** The file name without the extension. Pair of `defaultEntryTitle` on the backend. */
export function titleFromFilename(filename: string): string {
  const segments = filename.split('/')
  const base = segments[segments.length - 1] ?? filename
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return base
  return base.slice(0, dot)
}

/**
 * Required fields the batch does **not** fill.
 *
 * Without this warning, a table with another `required` field would make every row
 * fail the server validation and the user would only find out from the report.
 */
export function unmetRequiredFields(
  table: WorkspaceTableShowResponse,
  titleFieldId: string,
  fileFieldId: string,
): Array<WorkspaceFieldShowResponse> {
  return (table.fields ?? []).filter((field) => {
    if (field.trashed || field.native) return false
    if (!field.required) return false
    if (field._id === titleFieldId) return false
    if (field._id === fileFieldId) return false
    return true
  })
}

export type FileBatchLimits = {
  /** Accepted extensions, without the dot. Empty accepts any. */
  readonly accepted: ReadonlyArray<string>
  /** Bytes. */
  readonly maxSize: number
}

/**
 * Why the file does not get into the batch, or `null`. The same rules
 * `POST /files` checks (`FILE_UPLOAD_ACCEPTED` and `FILE_UPLOAD_MAX_SIZE`):
 * checked only on the server, the .txt was rejected after "Criar", with the
 * other files already uploaded and nothing created.
 */
export function fileBatchRejection(
  file: File,
  limits: FileBatchLimits,
): string | null {
  const dot = file.name.lastIndexOf('.')
  let extension = ''
  if (dot > 0) extension = file.name.slice(dot + 1).toLowerCase()

  const accepted = limits.accepted.map((entry) =>
    entry.replace(/^\./, '').toLowerCase(),
  )
  if (accepted.length > 0 && !accepted.includes(extension)) {
    return m.rows_file_batch_type_not_accepted()
  }

  if (limits.maxSize > 0 && file.size > limits.maxSize) {
    return m.rows_file_batch_too_large({ size: formatFileSize(limits.maxSize) })
  }

  return null
}
