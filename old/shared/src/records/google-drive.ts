/**
 * Google Drive integration: what the insert endpoints answer.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Row } from './row.js'
import type { GoogleDriveFields } from './table.js'

/** The documents the app can create in the user's Drive. */
export const GOOGLE_DOCUMENT_KIND = {
  DOCUMENT: 'document',
  SPREADSHEET: 'spreadsheet',
  PRESENTATION: 'presentation',
} as const

export type GoogleDocumentKind =
  (typeof GOOGLE_DOCUMENT_KIND)[keyof typeof GOOGLE_DOCUMENT_KIND]

/** What a Drive file id looks like: it goes into a request path, so it is checked first. */
export const GOOGLE_DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{10,128}$/

/** A file that could not become a row; the rest of the batch goes through. */
export type GoogleDriveInsertFailure = {
  fileId: string
  /** `null` when Google did not give the file to the app. */
  name: string | null
}

/** `POST /tables/:slug/rows/google-drive`: the rows born and what was left out. */
export type GoogleDriveInsertResult = {
  created: Row[]
  failed: GoogleDriveInsertFailure[]
}

/** At most this many files per request: the rows are created in sequence. */
export const GOOGLE_DRIVE_MAX_FILES = 50

/**
 * The Drive mapping of a table that has none saved. A table written before the integration
 * existed has no `googleDriveFields` in its document, and the database default only applies on
 * insert, so every reader goes through `of` instead of trusting the key to be there.
 */
export class GoogleDriveMappingDefaults {
  static readonly EMPTY: GoogleDriveFields = {
    name: null,
    mimeType: null,
    owner: null,
    modifiedTime: null,
    link: null,
    thumbnail: null,
  }

  /** A full mapping: every key the document lacks (or the whole mapping) comes back `null`. */
  static of(value?: Partial<GoogleDriveFields> | null): GoogleDriveFields {
    return {
      name: value?.name ?? null,
      mimeType: value?.mimeType ?? null,
      owner: value?.owner ?? null,
      modifiedTime: value?.modifiedTime ?? null,
      link: value?.link ?? null,
      thumbnail: value?.thumbnail ?? null,
    }
  }

  /** Is the title mapped? Without it there is no row worth creating. */
  static isMapped(value?: Partial<GoogleDriveFields> | null): boolean {
    return GoogleDriveMappingDefaults.of(value).name !== null
  }
}
