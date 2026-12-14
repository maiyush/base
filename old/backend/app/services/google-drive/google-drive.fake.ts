import {
  type GoogleDocumentKind,
  type GoogleDriveAccess,
  type GoogleDriveCreateResult,
  type GoogleDriveFile,
  type GoogleDriveFilesResult,
  type GoogleDriveThumbnailResult,
  GoogleDriveContract,
} from './google-drive.contract'

type GoogleDriveFakeOptions = {
  /** What `verifyToken` answers; default `ok`. */
  readonly access?: GoogleDriveAccess['kind']
  /** The Drive: what `getFiles` can find by id. */
  readonly files?: ReadonlyArray<GoogleDriveFile>
  /** `getFiles` and `createDocument` fail, as a Drive outage would. */
  readonly failing?: boolean
  /** The thumbnail bytes; without them the thumbnail is unavailable. */
  readonly thumbnail?: Buffer
}

/**
 * Google Drive in memory for unit and e2e specs (`backend.md` §5.3): no network, no Google
 * account. It keeps what was asked in `tokens`, `requested` and `created`.
 */
export class GoogleDriveFake extends GoogleDriveContract {
  readonly tokens: string[] = []
  readonly requested: string[] = []
  readonly created: Array<{ title: string; kind: GoogleDocumentKind }> = []

  constructor(private readonly options: GoogleDriveFakeOptions = {}) {
    super()
  }

  verifyToken(accessToken: string): Promise<GoogleDriveAccess> {
    this.tokens.push(accessToken)
    return Promise.resolve({ kind: this.options.access ?? 'ok' })
  }

  getFiles(
    _accessToken: string,
    fileIds: ReadonlyArray<string>,
  ): Promise<GoogleDriveFilesResult> {
    if (this.options.failing) return Promise.resolve({ kind: 'failed' })

    this.requested.push(...fileIds)
    const drive = this.options.files ?? []
    const files = fileIds.flatMap((id) =>
      drive.filter((file) => file.id === id),
    )
    const found = new Set(files.map((file) => file.id))
    const missing = fileIds.filter((id) => !found.has(id))
    return Promise.resolve({ kind: 'ok', files, missing })
  }

  createDocument(
    _accessToken: string,
    title: string,
    kind: GoogleDocumentKind,
  ): Promise<GoogleDriveCreateResult> {
    if (this.options.failing) return Promise.resolve({ kind: 'failed' })

    this.created.push({ title, kind })
    const id = `fake-${kind}-${this.created.length}-abcdefghij`
    return Promise.resolve({
      kind: 'created',
      file: {
        id,
        name: title,
        mimeType: `application/vnd.google-apps.${kind}`,
        ownerName: 'Fake Owner',
        modifiedTime: '2026-10-28T12:00:00.000Z',
        webViewLink: `https://docs.google.com/${kind}/d/${id}/edit`,
        thumbnailLink: null,
      },
    })
  }

  downloadThumbnail(): Promise<GoogleDriveThumbnailResult> {
    const bytes = this.options.thumbnail
    if (!bytes) return Promise.resolve({ kind: 'unavailable' })
    return Promise.resolve({ kind: 'image', bytes, mimeType: 'image/png' })
  }
}
