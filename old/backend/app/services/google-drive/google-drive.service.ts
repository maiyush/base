import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { z } from '#core/validator'
import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import SettingService from '#services/setting/setting.service'

import type {
  GoogleDocumentKind,
  GoogleDriveAccess,
  GoogleDriveCreateResult,
  GoogleDriveFile,
  GoogleDriveFilesResult,
  GoogleDriveThumbnailResult,
} from './google-drive.contract'
import {
  GOOGLE_DOCUMENT_KIND,
  GOOGLE_DRIVE_FILE_ID_PATTERN,
  GOOGLE_DRIVE_SCOPE,
  GoogleDriveContract,
} from './google-drive.contract'

export const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3/files'
export const GOOGLE_TOKEN_INFO = 'https://oauth2.googleapis.com/tokeninfo'

export const GOOGLE_DRIVE_FILE_FIELDS =
  'id,name,mimeType,owners(displayName,emailAddress),modifiedTime,webViewLink,thumbnailLink'

/** Responses of the metadata calls are tiny; the cap is only a seat belt. */
const JSON_MAX_BYTES = 1024 * 1024
const THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024
/** How many `files.get` run at the same time: enough for 50 files, kind to the quota. */
const FETCH_CONCURRENCY = 5

const MIME_BY_KIND = {
  [GOOGLE_DOCUMENT_KIND.DOCUMENT]: 'application/vnd.google-apps.document',
  [GOOGLE_DOCUMENT_KIND.SPREADSHEET]: 'application/vnd.google-apps.spreadsheet',
  [GOOGLE_DOCUMENT_KIND.PRESENTATION]:
    'application/vnd.google-apps.presentation',
} as const satisfies Record<GoogleDocumentKind, string>

const TokenInfoSchema = z.object({
  aud: z.string().optional(),
  azp: z.string().optional(),
  scope: z.string().optional(),
  expires_in: z.coerce.number().optional(),
})

const DriveFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  owners: z
    .array(
      z.object({
        displayName: z.string().optional(),
        emailAddress: z.string().optional(),
      }),
    )
    .optional(),
  modifiedTime: z.string().optional(),
  webViewLink: z.string().optional(),
  thumbnailLink: z.string().optional(),
})

type DriveFileBody = z.infer<typeof DriveFileSchema>

@Service()
export default class GoogleDriveService extends GoogleDriveContract {
  constructor(
    private readonly outbound: HttpOutboundContract,
    private readonly setting: SettingService,
  ) {
    super()
  }

  async verifyToken(accessToken: string): Promise<GoogleDriveAccess> {
    const setting = await this.setting.current()
    const clientId = setting.GOOGLE_CLIENT_ID?.trim()

    if (!setting.GOOGLE_DRIVE_ENABLED || !clientId) {
      return { kind: 'not-configured' }
    }

    try {
      // POST with a form body: the token stays out of the URL and of the access logs.
      const response = await this.outbound.safeFetch(
        GOOGLE_TOKEN_INFO,
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ access_token: accessToken }).toString(),
        },
        { protocols: ['https:'] },
      )
      if (!response.ok) return { kind: 'invalid' }

      const parsed = TokenInfoSchema.safeParse(
        JSON.parse(
          await this.outbound.readTextWithin(response, JSON_MAX_BYTES),
        ),
      )
      if (!parsed.success) return { kind: 'invalid' }

      const info = parsed.data
      const scopes = (info.scope ?? '').split(' ')
      const issuedToThisClient = info.aud === clientId || info.azp === clientId
      const alive = (info.expires_in ?? 0) > 0

      if (issuedToThisClient && alive && scopes.includes(GOOGLE_DRIVE_SCOPE))
        return { kind: 'ok' }
      return { kind: 'invalid' }
    } catch (error) {
      logger.error({ err: error }, '[google-drive > verify-token][error]:')
      return { kind: 'invalid' }
    }
  }

  async getFiles(
    accessToken: string,
    fileIds: ReadonlyArray<string>,
  ): Promise<GoogleDriveFilesResult> {
    const files: GoogleDriveFile[] = []
    const missing: string[] = []

    try {
      for (let start = 0; start < fileIds.length; start += FETCH_CONCURRENCY) {
        const batch = fileIds.slice(start, start + FETCH_CONCURRENCY)
        const results = await Promise.all(
          batch.map((id) => this.getFile(accessToken, id)),
        )
        results.forEach((file, index) => {
          if (file) files.push(file)
          else missing.push(batch[index] ?? '')
        })
      }
    } catch (error) {
      logger.error({ err: error }, '[google-drive > get-files][error]:')
      return { kind: 'failed' }
    }

    return { kind: 'ok', files, missing }
  }

  async createDocument(
    accessToken: string,
    title: string,
    kind: GoogleDocumentKind,
  ): Promise<GoogleDriveCreateResult> {
    try {
      const response = await this.outbound.safeFetch(
        `${GOOGLE_DRIVE_API}?${new URLSearchParams({ fields: GOOGLE_DRIVE_FILE_FIELDS }).toString()}`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ name: title, mimeType: MIME_BY_KIND[kind] }),
        },
        { protocols: ['https:'] },
      )
      if (!response.ok) return { kind: 'failed' }

      const parsed = DriveFileSchema.safeParse(
        JSON.parse(
          await this.outbound.readTextWithin(response, JSON_MAX_BYTES),
        ),
      )
      if (!parsed.success) return { kind: 'failed' }

      return { kind: 'created', file: GoogleDriveService.toFile(parsed.data) }
    } catch (error) {
      logger.error({ err: error }, '[google-drive > create-document][error]:')
      return { kind: 'failed' }
    }
  }

  async downloadThumbnail(
    accessToken: string,
    thumbnailLink: string,
  ): Promise<GoogleDriveThumbnailResult> {
    try {
      const url = new URL(thumbnailLink)
      // The link comes from Google's response, but it is still a URL the server will open:
      // only Google's image host, over https, receives the token.
      if (
        url.protocol !== 'https:' ||
        !url.hostname.endsWith('.googleusercontent.com')
      ) {
        return { kind: 'unavailable' }
      }

      const response = await this.outbound.safeFetch(
        url,
        { headers: { authorization: `Bearer ${accessToken}` } },
        { protocols: ['https:'] },
      )
      const mimeType = response.headers.get('content-type') ?? ''
      if (!response.ok || !mimeType.startsWith('image/')) {
        return { kind: 'unavailable' }
      }

      // Declared size first: a huge body must not be buffered just to be refused.
      const declared = Number(response.headers.get('content-length') ?? 0)
      if (declared > THUMBNAIL_MAX_BYTES) return { kind: 'unavailable' }

      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.byteLength === 0 || bytes.byteLength > THUMBNAIL_MAX_BYTES) {
        return { kind: 'unavailable' }
      }

      return { kind: 'image', bytes, mimeType }
    } catch (error) {
      logger.error({ err: error }, '[google-drive > thumbnail][error]:')
      return { kind: 'unavailable' }
    }
  }

  /** `null` when Google does not give the file to the app (404): it is a fact, not a failure. A 403 is a quota or permission failure and must not pass as "missing". */
  private async getFile(
    accessToken: string,
    id: string,
  ): Promise<GoogleDriveFile | null> {
    if (!GOOGLE_DRIVE_FILE_ID_PATTERN.test(id)) return null

    const response = await this.outbound.safeFetch(
      `${GOOGLE_DRIVE_API}/${encodeURIComponent(id)}?${new URLSearchParams({ fields: GOOGLE_DRIVE_FILE_FIELDS }).toString()}`,
      { headers: { authorization: `Bearer ${accessToken}` } },
      { protocols: ['https:'] },
    )
    if (response.status === 404) return null
    if (!response.ok)
      throw new Error(`Drive files.get answered ${response.status}`)

    const parsed = DriveFileSchema.safeParse(
      JSON.parse(await this.outbound.readTextWithin(response, JSON_MAX_BYTES)),
    )
    if (!parsed.success) return null
    return GoogleDriveService.toFile(parsed.data)
  }

  private static toFile(body: DriveFileBody): GoogleDriveFile {
    const owner = body.owners?.[0]
    return {
      id: body.id,
      name: body.name,
      mimeType: body.mimeType,
      ownerName: owner?.displayName ?? owner?.emailAddress ?? null,
      modifiedTime: body.modifiedTime ?? null,
      webViewLink: body.webViewLink ?? null,
      thumbnailLink: body.thumbnailLink ?? null,
    }
  }
}
