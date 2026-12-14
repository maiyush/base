import {
  FIELD_FORMAT,
  FIELD_TYPE,
  GoogleDriveMappingDefaults,
} from '@lowcodejs/shared'
import type {
  Field,
  GoogleDriveFields,
  RowPayload,
  Table,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { GoogleDriveFile } from '#services/google-drive/google-drive.contract'

/** The Drive formats the template dropdown knows. The key is the option id. */
export const GOOGLE_DRIVE_FORMAT = {
  PDF: { key: 'pdf', label: 'PDF' },
  DOCUMENT: { key: 'documento', label: 'Documento' },
  SPREADSHEET: { key: 'planilha', label: 'Planilha' },
  PRESENTATION: { key: 'apresentacao', label: 'Apresentação' },
  IMAGE: { key: 'imagem', label: 'Imagem' },
  FOLDER: { key: 'pasta', label: 'Pasta' },
  OTHER: { key: 'outro', label: 'Outro' },
} as const

export type GoogleDriveFormat =
  (typeof GOOGLE_DRIVE_FORMAT)[keyof typeof GOOGLE_DRIVE_FORMAT]

/** The metadata that fills a row, one per key of `GoogleDriveFields`. */
type DriveMetadata = keyof GoogleDriveFields

/** The field types each metadata can go into. Written, not guessed: it is what the dialog offers. */
const ACCEPTED_TYPES = {
  name: [FIELD_TYPE.TEXT_SHORT],
  mimeType: [FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.DROPDOWN],
  owner: [FIELD_TYPE.TEXT_SHORT],
  modifiedTime: [FIELD_TYPE.DATE],
  link: [FIELD_TYPE.TEXT_SHORT],
  thumbnail: [FIELD_TYPE.FILE],
} as const satisfies Record<DriveMetadata, ReadonlyArray<string>>

const TEXT_SHORT_MAX = 1_000

/**
 * Turns the metadata of a Drive file into the payload of a row, through the mapping the table
 * keeps in `googleDriveFields`. No I/O: a concrete service (`solid.md`, "Quando criar contrato").
 */
@Service()
export default class GoogleDriveRowService {
  private static isMetadata(key: string): key is DriveMetadata {
    return key in ACCEPTED_TYPES
  }

  formatOf(mimeType: string): GoogleDriveFormat {
    if (mimeType === 'application/pdf') return GOOGLE_DRIVE_FORMAT.PDF
    if (mimeType === 'application/vnd.google-apps.folder')
      return GOOGLE_DRIVE_FORMAT.FOLDER
    if (mimeType.startsWith('image/')) return GOOGLE_DRIVE_FORMAT.IMAGE
    if (
      mimeType === 'application/vnd.google-apps.document' ||
      mimeType === 'application/msword' ||
      mimeType.startsWith(
        'application/vnd.openxmlformats-officedocument.wordprocessingml',
      )
    )
      return GOOGLE_DRIVE_FORMAT.DOCUMENT
    if (
      mimeType === 'application/vnd.google-apps.spreadsheet' ||
      mimeType === 'application/vnd.ms-excel' ||
      mimeType.startsWith(
        'application/vnd.openxmlformats-officedocument.spreadsheetml',
      )
    )
      return GOOGLE_DRIVE_FORMAT.SPREADSHEET
    if (
      mimeType === 'application/vnd.google-apps.presentation' ||
      mimeType === 'application/vnd.ms-powerpoint' ||
      mimeType.startsWith(
        'application/vnd.openxmlformats-officedocument.presentationml',
      )
    )
      return GOOGLE_DRIVE_FORMAT.PRESENTATION
    return GOOGLE_DRIVE_FORMAT.OTHER
  }

  /** Is anything mapped? Without the name there is no row worth creating. */
  isMapped(mapping?: Partial<GoogleDriveFields> | null): boolean {
    return GoogleDriveMappingDefaults.isMapped(mapping)
  }

  /**
   * The mapping keys whose target field does not accept that metadata: the field does not
   * exist in the table, has another type, or (for the link) is not a URL text.
   */
  incompatible(
    fields: ReadonlyArray<Field>,
    mapping: GoogleDriveFields,
  ): ReadonlyArray<DriveMetadata> {
    const wrong: DriveMetadata[] = []

    for (const key of Object.keys(ACCEPTED_TYPES).filter((candidate) =>
      GoogleDriveRowService.isMetadata(candidate),
    )) {
      const fieldId = mapping[key]
      if (!fieldId) continue

      const field = fields.find((candidate) => candidate._id === fieldId)
      const accepted: ReadonlyArray<string> = ACCEPTED_TYPES[key]
      const fits =
        field !== undefined &&
        accepted.includes(field.type) &&
        (key !== 'link' || field.format === FIELD_FORMAT.URL)
      if (!fits) wrong.push(key)
    }

    return wrong
  }

  /**
   * The row payload of one file. A metadata with no mapped field, or whose field no longer
   * fits, is left out (the row still gets what fits); `thumbnailId` is the Storage document
   * the thumbnail was copied into, or `null`.
   */
  payloadOf(
    file: GoogleDriveFile,
    table: Pick<Table, 'fields'> & {
      readonly googleDriveFields?: Partial<GoogleDriveFields> | null
    },
    thumbnailId: string | null,
  ): RowPayload {
    const payload: RowPayload = {}
    const mapping = GoogleDriveMappingDefaults.of(table.googleDriveFields)

    const put = (
      key: DriveMetadata,
      value: (field: Field) => RowPayload[string] | undefined,
    ): void => {
      const fieldId = mapping[key]
      if (!fieldId) return
      const field = table.fields.find((candidate) => candidate._id === fieldId)
      if (!field) return
      const accepted: ReadonlyArray<string> = ACCEPTED_TYPES[key]
      if (!accepted.includes(field.type)) return

      const resolved = value(field)
      if (resolved !== undefined) payload[field.slug] = resolved
    }

    put('name', () => file.name.trim().slice(0, TEXT_SHORT_MAX))
    put('owner', () => file.ownerName?.slice(0, TEXT_SHORT_MAX))
    put('link', (field) => {
      if (field.format !== FIELD_FORMAT.URL || !file.webViewLink)
        return undefined
      return file.webViewLink
    })
    put('modifiedTime', () => {
      if (!file.modifiedTime) return undefined
      if (Number.isNaN(new Date(file.modifiedTime).getTime())) return undefined
      return file.modifiedTime
    })
    put('mimeType', (field) => {
      const format = this.formatOf(file.mimeType)
      if (field.type === FIELD_TYPE.TEXT_SHORT) return format.label
      const option = (field.dropdown ?? []).find(
        (candidate) =>
          candidate.id === format.key ||
          candidate.label.trim().toLowerCase() === format.label.toLowerCase(),
      )
      if (!option) return undefined
      return [option.id]
    })
    put('thumbnail', () => {
      if (!thumbnailId) return undefined
      return [thumbnailId]
    })

    return payload
  }
}
