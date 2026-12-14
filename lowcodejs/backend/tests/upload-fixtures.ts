import { randomBytes } from 'node:crypto'

import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
import supertest from 'supertest'

import { kernel } from '#start/kernel'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The multipart upload against the **local** driver (the installation default):
 * `POST /files` -> `PUT` of each part to the signed URL ->
 * `POST /files/:_id/complete`. The `storage/files` actions start from these
 * steps.
 *
 * `UPLOAD_PART_SIZE` is the storage contract's `DEFAULT_PART_SIZE`.
 */
export const UPLOAD_PART_SIZE = 8 * 1024 * 1024

/** The signed URLs are absolute; supertest wants the relative path. */
export function pathOf(url: string): string {
  const parsed = new URL(url)
  return `${parsed.pathname}${parsed.search}`
}

/** The default ceiling is 10 MB, and the slicing cases declare large sizes. */
export async function allowLargeUploads(): Promise<void> {
  await setInstanceSetting({ FILE_UPLOAD_MAX_SIZE: 15 * 1024 * 1024 * 1024 })
}

export async function startUpload(
  cookies: Array<string>,
  body: {
    fileName: string
    mimeType: string
    size: number
    staticName?: string
  },
): Promise<supertest.Response> {
  return supertest(kernel.server)
    .post('/files')
    .set('Cookie', cookies)
    .send(body)
}

/**
 * The instance Setting: without a workspace header the request operates the
 * installation, so it is the `workspace: null` one the use-case reads.
 */
export async function setInstanceSetting(
  patch: Record<string, unknown>,
): Promise<void> {
  await stores.settings
    .collection()
    .updateOne({ workspace: null }, { $set: patch }, { upsert: true })
}

export async function completeUpload(
  cookies: Array<string>,
  fileId: string,
  parts: Array<{ partNumber: number; eTag: string }>,
): Promise<supertest.Response> {
  return supertest(kernel.server)
    .post(`/files/${fileId}/complete`)
    .set('Cookie', cookies)
    .send({ parts })
}

export async function sendPart(
  url: string,
  content: Buffer,
): Promise<supertest.Response> {
  return supertest(kernel.server)
    .put(pathOf(url))
    .set('Content-Type', 'application/octet-stream')
    .send(content)
}

/** Uploads a single-part file and completes it. Returns the finished document. */
export async function uploadFile(
  cookies: Array<string>,
  fileName: string,
): Promise<supertest.Response> {
  const content = randomBytes(64)

  const created = await startUpload(cookies, {
    fileName,
    mimeType: 'text/plain',
    size: content.length,
  })

  const sent = await sendPart(created.body.parts[0].url, content)

  return completeUpload(cookies, created.body.file._id, [
    { partNumber: 1, eTag: sent.body.eTag },
  ])
}

/**
 * The S3 test storage: the MinIO of `backend/docker-compose.yml`, built from
 * source and prepared by `infra/minio/minio-setup.sh` (private bucket, app user
 * scoped to it). Never production, which is AWS S3 or Cloudflare R2
 * (`docs/DECISIONS.md` #11, `tooling.md` §8.4). The values are the compose
 * defaults.
 */
export const S3_TEST_STORAGE = {
  endpoint: 'http://127.0.0.1:9100',
  region: 'us-east-1',
  // One bucket per worker (`infra/minio/minio-setup.sh` creates w1..w16): the
  // workers upload side by side (`tooling.md` §10.6).
  bucket: `lowcodejs-test-w${process.env.VITEST_POOL_ID ?? '1'}`,
  accessKey: 'lowcodejs-app',
  secretKey: 'lowcodejs-app-secret',
} as const

/**
 * Points the installation at the S3 test storage through `PUT /setting`, the
 * same path an operator takes, so the credentials are sealed as in production.
 */
export async function useS3TestStorage(cookies: Array<string>): Promise<void> {
  const response = await supertest(kernel.server)
    .put('/setting')
    .set('Cookie', cookies)
    .send({
      STORAGE_DRIVER: 's3',
      STORAGE_ENDPOINT: S3_TEST_STORAGE.endpoint,
      STORAGE_REGION: S3_TEST_STORAGE.region,
      STORAGE_BUCKET: S3_TEST_STORAGE.bucket,
      STORAGE_ACCESS_KEY: S3_TEST_STORAGE.accessKey,
      STORAGE_SECRET_KEY: S3_TEST_STORAGE.secretKey,
    })
  if (response.statusCode !== 200) {
    throw new Error(
      `S3 test storage refused: ${response.statusCode} ${JSON.stringify(response.body)}`,
    )
  }
}

/**
 * A client with the app's own credentials, to look at the bucket the way the
 * API does (and only the way the API may: the user is scoped to one bucket).
 */
export function s3TestClient(): S3Client {
  return new S3Client({
    credentials: {
      accessKeyId: S3_TEST_STORAGE.accessKey,
      secretAccessKey: S3_TEST_STORAGE.secretKey,
    },
    region: S3_TEST_STORAGE.region,
    endpoint: S3_TEST_STORAGE.endpoint,
    forcePathStyle: true,
  })
}

/** Whether the object is still in the test bucket. */
export async function s3ObjectExists(key: string): Promise<boolean> {
  try {
    await s3TestClient().send(
      new HeadObjectCommand({ Bucket: S3_TEST_STORAGE.bucket, Key: key }),
    )
    return true
  } catch {
    return false
  }
}

/** `PUT` straight to the storage, as the browser does with a signed URL. */
export function putToStorage(
  url: string,
  content: Buffer,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(url, { method: 'PUT', body: content, headers })
}

/**
 * Uploads a one-part file through the S3 test storage and completes it;
 * returns the `complete` response. `mimeType` is the one declared on `create`.
 */
export async function uploadToS3(
  cookies: Array<string>,
  input: { fileName: string; mimeType: string; content: Buffer },
): Promise<supertest.Response> {
  const created = await startUpload(cookies, {
    fileName: input.fileName,
    mimeType: input.mimeType,
    size: input.content.length,
  })
  const sent = await putToStorage(created.body.parts[0].url, input.content, {
    'Content-Type': input.mimeType,
  })
  return completeUpload(cookies, created.body.file._id, [
    { partNumber: 1, eTag: sent.headers.get('etag') ?? '' },
  ])
}

/**
 * Resets what the upload touches and allows the multipart extensions: the
 * default `FILE_UPLOAD_ACCEPTED` is `jpg;jpeg;png;pdf`, and `create` checks it.
 * The cases that measure the extension policy rewrite the list.
 */
export async function resetUploadSuite(): Promise<void> {
  await resetSuite(
    stores.storages,
    stores.workspaceMembers,
    stores.workspaces,
    stores.settings,
  )

  // The default `FILE_UPLOAD_ACCEPTED` is `jpg;jpeg;png;pdf`, and `create` started
  // checking it. The cases below exercise multipart, and not the extension
  // policy: without this line they would stop at 422 before reaching what they
  // measure. The policy has its own cases in "extensão aceita".
  await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'txt;bin;pdf;png' })
}

/**
 * A one-page PDF with `text` in Helvetica, built by hand: the minimum a
 * text extractor reads, without depending on a generator.
 */
export function onePagePdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(out.length)
    out += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = out.length
  const entries = offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** A valid 1x1 PNG: the smallest file that passes as an image. */
export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
