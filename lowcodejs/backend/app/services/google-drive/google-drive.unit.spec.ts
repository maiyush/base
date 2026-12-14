import { configureServiceTest } from 'fastify-decorators/testing'
import { Response } from 'undici'
import { describe, expect, it } from 'vitest'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import { HttpOutboundFake } from '#services/http-outbound/http-outbound.fake'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'

import {
  GOOGLE_DOCUMENT_KIND,
  GOOGLE_DRIVE_SCOPE,
  GoogleDriveContract,
} from './google-drive.contract'
import { GoogleDriveFake } from './google-drive.fake'
import GoogleDriveService, {
  GOOGLE_DRIVE_API,
  GOOGLE_DRIVE_FILE_FIELDS,
  GOOGLE_TOKEN_INFO,
} from './google-drive.service'

const CLIENT_ID = '123-abc.apps.googleusercontent.com'
const FILE_ID = '1AbCdEfGhIjKlMnOpQrStUv'
const OTHER_ID = '1ZzZzZzZzZzZzZzZzZzZzZz'

type SettingStub = {
  GOOGLE_DRIVE_ENABLED: boolean
  GOOGLE_CLIENT_ID: string | null
}

function build(setting: SettingStub = enabled()): {
  service: GoogleDriveService
  outbound: HttpOutboundFake
} {
  const outbound = new HttpOutboundFake()
  const service = configureServiceTest({
    service: GoogleDriveService,
    mocks: [
      provide(HttpOutboundContract, outbound),
      provide(SettingService, {
        current: async (): Promise<SettingStub> => setting,
      }),
    ],
  })
  return { service, outbound }
}

function enabled(): SettingStub {
  return { GOOGLE_DRIVE_ENABLED: true, GOOGLE_CLIENT_ID: CLIENT_ID }
}

function fileUrl(id: string): string {
  return `${GOOGLE_DRIVE_API}/${id}?${new URLSearchParams({ fields: GOOGLE_DRIVE_FILE_FIELDS }).toString()}`
}

describe('GoogleDriveService.verifyToken', () => {
  it('answers not-configured when the integration is off or has no client id', async () => {
    const off = build({ ...enabled(), GOOGLE_DRIVE_ENABLED: false })
    const noClient = build({ ...enabled(), GOOGLE_CLIENT_ID: null })

    expect(await off.service.verifyToken('t')).toEqual({
      kind: 'not-configured',
    })
    expect(await noClient.service.verifyToken('t')).toEqual({
      kind: 'not-configured',
    })
    expect(off.outbound.requests).toHaveLength(0)
  })

  it('accepts a live token issued to this instance client with drive.file', async () => {
    const { service, outbound } = build()
    outbound.respondJson(GOOGLE_TOKEN_INFO, {
      aud: CLIENT_ID,
      scope: `openid ${GOOGLE_DRIVE_SCOPE}`,
      expires_in: '3000',
    })

    expect(await service.verifyToken('ya29.token')).toEqual({ kind: 'ok' })
    // The token travels in the body, never in the URL.
    expect(outbound.requests[0]?.url).toBe(GOOGLE_TOKEN_INFO)
    expect(outbound.requests[0]?.init?.body).toContain(
      'access_token=ya29.token',
    )
  })

  it('refuses a token issued to another OAuth client', async () => {
    const { service, outbound } = build()
    outbound.respondJson(GOOGLE_TOKEN_INFO, {
      aud: 'another-app.apps.googleusercontent.com',
      scope: GOOGLE_DRIVE_SCOPE,
      expires_in: '3000',
    })

    expect(await service.verifyToken('t')).toEqual({ kind: 'invalid' })
  })

  it('refuses a token without the drive.file scope, an expired one and a Google refusal', async () => {
    const noScope = build()
    noScope.outbound.respondJson(GOOGLE_TOKEN_INFO, {
      aud: CLIENT_ID,
      scope: 'openid email',
      expires_in: '3000',
    })
    const expired = build()
    expired.outbound.respondJson(GOOGLE_TOKEN_INFO, {
      aud: CLIENT_ID,
      scope: GOOGLE_DRIVE_SCOPE,
      expires_in: '0',
    })
    const rejected = build()
    rejected.outbound.respondJson(
      GOOGLE_TOKEN_INFO,
      { error: 'invalid_token' },
      400,
    )

    expect(await noScope.service.verifyToken('t')).toEqual({ kind: 'invalid' })
    expect(await expired.service.verifyToken('t')).toEqual({ kind: 'invalid' })
    expect(await rejected.service.verifyToken('t')).toEqual({ kind: 'invalid' })
  })
})

describe('GoogleDriveService.getFiles', () => {
  it('flattens the metadata and reports what Google did not give', async () => {
    const { service, outbound } = build()
    outbound.respondJson(fileUrl(FILE_ID), {
      id: FILE_ID,
      name: 'Relatório do Projeto Alfa.pdf',
      mimeType: 'application/pdf',
      owners: [
        { displayName: 'Jess Hemerly', emailAddress: 'jess@exemplo.com' },
      ],
      modifiedTime: '2026-09-10T10:00:00.000Z',
      webViewLink: 'https://drive.google.com/file/d/x/view',
      thumbnailLink: 'https://lh3.googleusercontent.com/t=s220',
    })
    outbound.respondJson(fileUrl(OTHER_ID), { error: { code: 404 } }, 404)

    const result = await service.getFiles('t', [FILE_ID, OTHER_ID, '../escape'])

    expect(result).toEqual({
      kind: 'ok',
      files: [
        {
          id: FILE_ID,
          name: 'Relatório do Projeto Alfa.pdf',
          mimeType: 'application/pdf',
          ownerName: 'Jess Hemerly',
          modifiedTime: '2026-09-10T10:00:00.000Z',
          webViewLink: 'https://drive.google.com/file/d/x/view',
          thumbnailLink: 'https://lh3.googleusercontent.com/t=s220',
        },
      ],
      missing: [OTHER_ID, '../escape'],
    })
    // An id outside the Drive pattern never becomes a request.
    expect(outbound.requests.map((r) => r.url)).not.toContain(
      expect.stringContaining('escape'),
    )
    expect(outbound.requests[0]?.init?.headers).toMatchObject({
      authorization: 'Bearer t',
    })
  })

  it('fails when Google answers a server error', async () => {
    const { service, outbound } = build()
    outbound.respondJson(fileUrl(FILE_ID), {}, 500)

    expect(await service.getFiles('t', [FILE_ID])).toEqual({ kind: 'failed' })
  })
})

describe('GoogleDriveService.createDocument', () => {
  it('creates the Google document type that was asked for', async () => {
    const { service, outbound } = build()
    outbound.respondJson(
      `${GOOGLE_DRIVE_API}?${new URLSearchParams({ fields: GOOGLE_DRIVE_FILE_FIELDS }).toString()}`,
      {
        id: FILE_ID,
        name: 'Ata',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        webViewLink: 'https://docs.google.com/spreadsheets/d/x/edit',
      },
    )

    const result = await service.createDocument(
      't',
      'Ata',
      GOOGLE_DOCUMENT_KIND.SPREADSHEET,
    )

    expect(result.kind).toBe('created')
    expect(outbound.requests[0]?.init?.body).toBe(
      JSON.stringify({
        name: 'Ata',
        mimeType: 'application/vnd.google-apps.spreadsheet',
      }),
    )
  })

  it('fails when Google refuses', async () => {
    const { service, outbound } = build()
    outbound.respondJson(
      `${GOOGLE_DRIVE_API}?${new URLSearchParams({ fields: GOOGLE_DRIVE_FILE_FIELDS }).toString()}`,
      {},
      403,
    )

    expect(
      await service.createDocument('t', 'Ata', GOOGLE_DOCUMENT_KIND.DOCUMENT),
    ).toEqual({ kind: 'failed' })
  })
})

describe('GoogleDriveService.downloadThumbnail', () => {
  const LINK = 'https://lh3.googleusercontent.com/abc=s220'

  it('only opens Google image hosts over https', async () => {
    const { service, outbound } = build()

    expect(
      await service.downloadThumbnail('t', 'https://evil.example.com/a.png'),
    ).toEqual({ kind: 'unavailable' })
    expect(
      await service.downloadThumbnail(
        't',
        'http://lh3.googleusercontent.com/a',
      ),
    ).toEqual({ kind: 'unavailable' })
    expect(outbound.requests).toHaveLength(0)
  })

  it('returns the image bytes and mime type', async () => {
    const { service, outbound } = build()
    outbound.routes.set(
      LINK,
      () =>
        new Response(Buffer.from([1, 2, 3]), {
          headers: { 'content-type': 'image/png' },
        }),
    )

    const result = await service.downloadThumbnail('t', LINK)

    expect(result).toEqual({
      kind: 'image',
      bytes: Buffer.from([1, 2, 3]),
      mimeType: 'image/png',
    })
  })

  it('is unavailable when the answer is not an image', async () => {
    const { service, outbound } = build()
    outbound.routes.set(
      LINK,
      () =>
        new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    )

    expect(await service.downloadThumbnail('t', LINK)).toEqual({
      kind: 'unavailable',
    })
  })
})

describe('GoogleDriveFake', () => {
  it('honors the contract and finds files by id', async () => {
    const drive = new GoogleDriveFake({
      files: [
        {
          id: FILE_ID,
          name: 'a',
          mimeType: 'application/pdf',
          ownerName: null,
          modifiedTime: null,
          webViewLink: null,
          thumbnailLink: null,
        },
      ],
    })

    expect(drive).toBeInstanceOf(GoogleDriveContract)
    const result = await drive.getFiles('t', [FILE_ID, OTHER_ID])
    expect(result.kind === 'ok' && result.missing).toEqual([OTHER_ID])
  })
})
