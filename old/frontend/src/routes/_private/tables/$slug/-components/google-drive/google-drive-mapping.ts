import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type {
  GoogleDriveFields,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

/** One line of the mapping table: the Drive metadata, the field types it accepts and its label. */
export type GoogleDriveMappingRow = {
  readonly key: keyof GoogleDriveFields
  readonly label: () => string
  readonly accepts: ReadonlyArray<FieldType>
  /** The kind of field the column "Tipo de campo" shows. */
  readonly typeLabel: () => string
}

/**
 * The mapping the screen offers. It mirrors the backend (`GoogleDriveRowService`): the same
 * keys and the same field types, so a choice the dialog allows is a choice the API accepts.
 */
export class GoogleDriveMapping {
  static readonly ROWS: ReadonlyArray<GoogleDriveMappingRow> = [
    {
      key: 'name',
      label: m.tables_google_drive_mapping_name,
      accepts: [FIELD_TYPE.TEXT_SHORT],
      typeLabel: m.tables_google_drive_mapping_type_text,
    },
    {
      key: 'mimeType',
      label: m.tables_google_drive_mapping_mime_type,
      accepts: [FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.DROPDOWN],
      typeLabel: m.tables_google_drive_mapping_type_choice,
    },
    {
      key: 'owner',
      label: m.tables_google_drive_mapping_owner,
      accepts: [FIELD_TYPE.TEXT_SHORT],
      typeLabel: m.tables_google_drive_mapping_type_text,
    },
    {
      key: 'modifiedTime',
      label: m.tables_google_drive_mapping_modified_time,
      accepts: [FIELD_TYPE.DATE],
      typeLabel: m.tables_google_drive_mapping_type_date,
    },
    {
      key: 'link',
      label: m.tables_google_drive_mapping_link,
      accepts: [FIELD_TYPE.TEXT_SHORT],
      typeLabel: m.tables_google_drive_mapping_type_url,
    },
    {
      key: 'thumbnail',
      label: m.tables_google_drive_mapping_thumbnail,
      accepts: [FIELD_TYPE.FILE],
      typeLabel: m.tables_google_drive_mapping_type_file,
    },
  ]

  /** The table fields that can receive that metadata (the link needs the URL format). */
  static candidates(
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
    row: GoogleDriveMappingRow,
  ): ReadonlyArray<WorkspaceFieldShowResponse> {
    return fields.filter(
      (field) =>
        !field.native &&
        row.accepts.includes(field.type) &&
        (row.key !== 'link' || field.format === FIELD_FORMAT.URL),
    )
  }
}
