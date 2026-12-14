import type { GoogleDocumentKind } from '@lowcodejs/shared'

/**
 * Scope of the Google Drive integration: `drive.file` is the narrowest one. The app only
 * sees what the user picked in the Picker or what the app itself created, and, being a
 * non-sensitive scope, it does not put each instance through Google's verification.
 */
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export { GOOGLE_DOCUMENT_KIND } from '@lowcodejs/shared'
export type { GoogleDocumentKind }

export { GOOGLE_DRIVE_FILE_ID_PATTERN } from '@lowcodejs/shared'

/** The metadata of a Drive file that fills the row, already flat. */
export type GoogleDriveFile = {
  readonly id: string
  readonly name: string
  readonly mimeType: string
  readonly ownerName: string | null
  /** ISO 8601, as Google sends it. */
  readonly modifiedTime: string | null
  readonly webViewLink: string | null
  /** Short-lived: it must be copied, never stored. */
  readonly thumbnailLink: string | null
}

/**
 * Whether the token the browser sent can be trusted: it was issued to **this** instance's OAuth
 * client (`aud`) and carries the `drive.file` scope. Without that check, a token issued to
 * any other app would work here.
 */
export type GoogleDriveAccess =
  | { readonly kind: 'ok' }
  | { readonly kind: 'not-configured' }
  | { readonly kind: 'invalid' }

export type GoogleDriveFilesResult =
  | {
      readonly kind: 'ok'
      readonly files: ReadonlyArray<GoogleDriveFile>
      /** Ids Google did not return (not shared with the app, deleted). */
      readonly missing: ReadonlyArray<string>
    }
  | { readonly kind: 'failed' }

export type GoogleDriveCreateResult =
  | { readonly kind: 'created'; readonly file: GoogleDriveFile }
  | { readonly kind: 'failed' }

export type GoogleDriveThumbnailResult =
  | {
      readonly kind: 'image'
      readonly bytes: Buffer
      readonly mimeType: string
    }
  | { readonly kind: 'unavailable' }

/**
 * Google Drive, behind a contract because it is external I/O. The browser obtains the access
 * token (Google Identity Services, one hour) and sends it on each request: nothing here
 * stores it, and there is no Client Secret nor refresh token.
 */
export abstract class GoogleDriveContract {
  abstract verifyToken(accessToken: string): Promise<GoogleDriveAccess>

  abstract getFiles(
    accessToken: string,
    fileIds: ReadonlyArray<string>,
  ): Promise<GoogleDriveFilesResult>

  abstract createDocument(
    accessToken: string,
    title: string,
    kind: GoogleDocumentKind,
  ): Promise<GoogleDriveCreateResult>

  abstract downloadThumbnail(
    accessToken: string,
    thumbnailLink: string,
  ): Promise<GoogleDriveThumbnailResult>
}
