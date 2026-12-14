import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { join, resolve, sep } from 'node:path'

import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { STORAGE_LOCATION } from '@lowcodejs/shared'
import type { Setting } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { DateContract } from '#services/date/date.contract'
import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import SettingService from '#services/setting/setting.service'
import SlugService from '#services/slug/slug.service'
import { Env } from '#start/env'

import type {
  DispositionMode,
  S3ProbeInput,
  S3ProbeResult,
  SignedUrlInput,
  StorageDriver,
} from './storage-config.contract'
import {
  INLINE_MIMETYPES,
  StorageConfigContract,
} from './storage-config.contract'

const LOCAL_STORAGE_DIR = '_storage'

/** Parts of ongoing local uploads. Outside the namespace of the served files. */
const LOCAL_UPLOADS_DIR = '.uploads'

/** Stability window of the read signed URLs, in seconds. */
const STABLE_WINDOW_SECONDS = 15 * 60

const OPTIMIZABLE_IMAGE_MIMETYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/bmp',
  'image/tiff',
])

/**
 * Extension -> mimetype, for when **there is no browser to ask**.
 *
 * Every platform upload brings the mimetype in the multipart itself; the exception is the
 * file that comes out of a `.zip`, where only the name exists.
 *
 * ponytail: a partial map, not the whole IANA table. `mime-types` is in
 * `node_modules` (transitive of socket.io) and would solve everything, but it brings no
 * types and `@types/mime-types` would be a new download to map two dozen
 * extensions. If one day the list needs to be exhaustive, swap this map for the
 * dependency -- the `mimetypeFor` signature does not change.
 *
 * What goes wrong here falls into `application/octet-stream`, which the browser downloads instead
 * of displaying. It corrupts nothing; it just stops opening in the tab.
 */
const MIMETYPE_BY_EXTENSION: Record<string, string> = {
  // Image -- it is the list that decides `.webp`, so it is the one that matters most.
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  heic: 'image/heic',

  // Documento
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  rtf: 'application/rtf',

  // Text and data
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',

  // Compactado
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  gz: 'application/gzip',
  tar: 'application/x-tar',

  // Midia
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}

/** Upload cap when the Setting has none. Same default as the schema. */
const DEFAULT_MAX_UPLOAD_SIZE = 10 * 1024 * 1024

/** What `LocalStorageService.initiateMultipartUpload` emits, and only that. */
const LOCAL_UPLOAD_ID = /^[0-9a-f]{32}$/

/** A real extension: no dot, no slash, no `..`. */
const SAFE_EXTENSION = /^[a-z0-9]{1,12}$/

/**
 * The only accepted `staticName` values.
 *
 * The value arrives in the `POST /files` body and became the key base **raw**:
 * `staticName: '../app/dist/index.js'` wrote outside `_storage`, and
 * `app/extensions/` is imported on the next boot. The closed list preserves the only
 * legitimate consumer -- branding, which overwrites keeping the same URL,
 * requested by the setup wizard and the settings screen -- and drops everything
 * else to the server random one, without requiring anything from the client.
 */
const STATIC_KEY_NAMES: ReadonlySet<string> = new Set([
  'logo-small',
  'logo-large',
  'logo-small-dark',
  'logo-large-dark',
  'login-background',
])

@Service()
export default class StorageConfigService implements StorageConfigContract {
  // Per-workspace cache: two customers point to different buckets and credentials,
  // so a single module client would serve the wrong S3.
  private readonly clients = new Map<
    string,
    { fingerprint: string; client: S3Client }
  >()

  constructor(
    private readonly slugService: SlugService,
    private readonly setting: SettingService,
    private readonly outbound: HttpOutboundContract,
    private readonly date: DateContract,
  ) {}

  async driver(): Promise<StorageDriver> {
    const setting = await this.setting.current()
    // Derived from the enum itself: a new location becomes accepted without a new branch
    // here, and a value outside it keeps falling into LOCAL.
    const driver = Object.values(STORAGE_LOCATION).find(
      (value) => value === setting.STORAGE_DRIVER,
    )
    return driver ?? STORAGE_LOCATION.LOCAL
  }

  async maxUploadSize(): Promise<number> {
    const setting = await this.setting.current()
    if (!setting.FILE_UPLOAD_MAX_SIZE) return DEFAULT_MAX_UPLOAD_SIZE
    return setting.FILE_UPLOAD_MAX_SIZE
  }

  async bucket(): Promise<string> {
    const setting = await this.setting.current()
    return setting.STORAGE_BUCKET ?? ''
  }

  async endpoint(): Promise<string | undefined> {
    const setting = await this.setting.current()
    return setting.STORAGE_ENDPOINT ?? undefined
  }

  localPath(): string {
    return join(process.cwd(), LOCAL_STORAGE_DIR)
  }

  localFilePath(filename: string): string {
    return this.containedPath(filename)
  }

  /**
   * Resolves a path **inside** `_storage` and refuses what escapes.
   *
   * `join` normalizes `..` and returns the outside path without complaining, and
   * `join(raiz, '/etc/passwd')` does not even normalize -- both went straight to
   * `writeFile`/`unlink`/`createReadStream`. The containment stays here because
   * this is the only point where the logical key becomes a file system
   * path: the whole local driver goes through `localFilePath` and
   * `localUploadPath`.
   */
  private containedPath(...segments: string[]): string {
    const root = this.localPath()
    const target = resolve(root, ...segments)

    if (!target.startsWith(root + sep)) {
      throw new Error(
        `[Storage] Caminho fora de ${LOCAL_STORAGE_DIR}: ${segments.join('/')}`,
      )
    }

    return target
  }

  url(key: string): string {
    return Env.APP_SERVER_URL.concat('/storage/').concat(key)
  }

  buildKey(input: {
    originalName: string
    mimetype: string
    staticName?: string
  }): string {
    // The key is a server `randomUUID()` (`backend.md` §5.4): the uploaded
    // name is kept only as metadata (`originalName`). The `filename` **is** the
    // file's public key, so the 122 random bits are what separates those who
    // have the link from those who do not.
    let base: string = randomUUID()
    if (input.staticName && STATIC_KEY_NAMES.has(input.staticName)) {
      base = input.staticName
    }

    const name = `${TenantScope.currentStoragePrefix()}${base}`

    if (this.isOptimizableImage(input.mimetype)) return `${name}.webp`

    return `${name}.${this.safeExtension(input.originalName)}`
  }

  isBrandingKey(key: string): boolean {
    // The key carries the environment prefix and the extension: `<prefixo>logo-small.webp`.
    const withoutExtension = key.slice(0, key.lastIndexOf('.'))
    const base = withoutExtension.slice(
      TenantScope.currentStoragePrefix().length,
    )
    return STATIC_KEY_NAMES.has(base)
  }

  safeExtension(originalName: string): string {
    const dot = originalName.lastIndexOf('.')
    if (dot === -1) return 'bin'

    const declared = originalName.slice(dot + 1).toLowerCase()

    // `split('.').pop()` of `nota.php/../../boot.js` is `php/../../boot.js`, and
    // that was what went into the file name -- the extension was the second
    // traversal route, independent of `staticName`. Outside the extension format, it
    // falls into `bin`, which no server executes.
    if (!SAFE_EXTENSION.test(declared)) return 'bin'

    return declared
  }

  isOptimizableImage(mimetype: string): boolean {
    return OPTIMIZABLE_IMAGE_MIMETYPES.has(mimetype)
  }

  mimetypeFor(filename: string): string {
    const extension = filename.split('.').pop()?.toLowerCase() ?? ''
    return MIMETYPE_BY_EXTENSION[extension] ?? 'application/octet-stream'
  }

  localUploadPath(uploadId: string): string {
    // The `uploadId` becomes a **directory**, and it arrives from the route parameter of the
    // part signed URL and from the Storage document. Only the format the
    // driver itself emits (`randomBytes(16).toString('hex')`) passes; anything
    // else never becomes a path.
    if (!LOCAL_UPLOAD_ID.test(uploadId)) {
      throw new Error(`[Storage] uploadId inválido: ${uploadId}`)
    }

    return this.containedPath(LOCAL_UPLOADS_DIR, uploadId)
  }

  signedUrl(input: SignedUrlInput): string {
    const params = this.canonicalParams({
      ...input.query,
      expires: String(this.expiresAt(input.expiresIn, input.stable)),
    })

    params.append('signature', this.sign(`${input.path}?${params.toString()}`))

    return `${Env.APP_SERVER_URL}${input.path}?${params.toString()}`
  }

  verifySignedUrl(
    path: string,
    query: Record<string, string | undefined>,
  ): boolean {
    const { signature, ...rest } = query
    if (!signature) return false

    const expires = Number(rest.expires)
    if (!Number.isFinite(expires)) return false
    if (expires * 1000 <= this.date.now().getTime()) return false

    const params = this.canonicalParams(rest)
    const canonical = `${path}?${params.toString()}`

    return this.matches(signature, this.sign(canonical))
  }

  /**
   * Different lengths make `timingSafeEqual` throw instead of returning
   * false, and the signature comes from the client.
   */
  private matches(signature: string, expected: string): boolean {
    if (signature.length !== expected.length) return false
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  }

  stableSigningDate(): Date {
    const seconds = Math.floor(this.date.now().getTime() / 1000)
    const bucket = seconds - (seconds % STABLE_WINDOW_SECONDS)
    return new Date(bucket * 1000)
  }

  /**
   * A sorted query without empty values, so that signing and checking build
   * exactly the same string regardless of the order in which the parameters
   * arrived in the URL.
   */
  private canonicalParams(
    query: Record<string, string | undefined>,
  ): URLSearchParams {
    const params = new URLSearchParams()

    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue
      params.append(key, value)
    }

    params.sort()
    return params
  }

  private expiresAt(expiresIn: number, stable?: boolean): number {
    const deadline = Math.floor(this.date.now().getTime() / 1000) + expiresIn
    if (!stable) return deadline

    // Rounds up: the URL repeats within the window and stays valid
    // for at least the requested `expiresIn`.
    return (
      deadline +
      ((STABLE_WINDOW_SECONDS - (deadline % STABLE_WINDOW_SECONDS)) %
        STABLE_WINDOW_SECONDS)
    )
  }

  /**
   * HMAC with `STORAGE_URL_SIGNING_KEY`, required and different from
   * `COOKIE_SECRET` (`start/env.ts`): no fallback and no old key accepted on
   * read.
   */
  private sign(payload: string): string {
    return createHmac('sha256', Env.STORAGE_URL_SIGNING_KEY)
      .update(payload)
      .digest('hex')
  }

  async clientFingerprint(): Promise<string> {
    const setting = await this.setting.current()
    return this.fingerprintOf(setting)
  }

  private fingerprintOf(setting: Setting): string {
    return [
      setting.STORAGE_ENDPOINT,
      setting.STORAGE_ACCESS_KEY,
      setting.STORAGE_SECRET_KEY,
      setting.STORAGE_REGION,
    ].join('|')
  }

  async s3Client(): Promise<S3Client> {
    const setting = await this.setting.current()

    // The credentials come from the environment Setting and may change at runtime; the
    // client is recreated when the fingerprint changes.
    const fingerprint = this.fingerprintOf(setting)

    const key = String(setting.workspace ?? 'instance')
    const cached = this.clients.get(key)
    if (cached && cached.fingerprint === fingerprint) return cached.client

    // The endpoint is written by whoever has MANAGE_SETTINGS and goes to the S3 client
    // ALONG with the credentials: pointing `STORAGE_ENDPOINT` to one's own host
    // hands over `STORAGE_ACCESS_KEY` and `STORAGE_SECRET_KEY` signed in the
    // `Authorization` header, and pointing it to `169.254.169.254` makes the server talk to
    // the cloud metadata endpoint.
    //
    // The validation runs before building the client, and the client only goes into the
    // cache afterwards: a refused endpoint is not kept.
    //
    // `STORAGE_ALLOW_PRIVATE_ENDPOINT` exists for the test S3 storage of
    // `backend/docker-compose.yml` (`http://localhost:9100`). The default is false,
    // and production (S3 or R2) never turns it on.
    if (setting.STORAGE_ENDPOINT) {
      await this.outbound.assertOutboundUrl(setting.STORAGE_ENDPOINT, {
        allowPrivate: Env.STORAGE_ALLOW_PRIVATE_ENDPOINT,
      })
    }

    const client = new S3Client({
      credentials: {
        accessKeyId: setting.STORAGE_ACCESS_KEY ?? '',
        secretAccessKey: setting.STORAGE_SECRET_KEY ?? '',
      },
      region: setting.STORAGE_REGION || 'us-east-1',
      endpoint: setting.STORAGE_ENDPOINT,
      forcePathStyle: true,
    })

    // The client of the previous credential goes down: S3Client holds a pool
    // of HTTP sockets, and changing the credential in the Setting kept the old one alive
    // until the process died.
    cached?.client.destroy()
    this.clients.set(key, { fingerprint, client })

    return client
  }

  async probeS3(input: S3ProbeInput): Promise<S3ProbeResult> {
    if (input.endpoint) {
      try {
        await this.outbound.assertOutboundUrl(input.endpoint, {
          allowPrivate: Env.STORAGE_ALLOW_PRIVATE_ENDPOINT,
        })
      } catch {
        return 'ENDPOINT_REJECTED'
      }
    }

    const client = new S3Client({
      credentials: {
        accessKeyId: input.accessKey,
        secretAccessKey: input.secretKey,
      },
      region: input.region || 'us-east-1',
      endpoint: input.endpoint || undefined,
      forcePathStyle: true,
      maxAttempts: 1,
    })

    try {
      await client.send(new HeadBucketCommand({ Bucket: input.bucket }), {
        abortSignal: AbortSignal.timeout(10_000),
      })
      return 'OK'
    } catch (error) {
      const metadata: unknown = Reflect.get(Object(error), '$metadata')
      const status: unknown = Reflect.get(Object(metadata), 'httpStatusCode')
      if (status === 404) return 'BUCKET_NOT_FOUND'
      if (status === 401 || status === 403) return 'ACCESS_DENIED'
      return 'UNREACHABLE'
    } finally {
      client.destroy()
    }
  }

  resolveDisposition(
    wantsInline: boolean,
    mimetype: string | null | undefined,
  ): DispositionMode {
    if (!wantsInline) return 'attachment'
    if (!mimetype || !INLINE_MIMETYPES.has(mimetype)) return 'attachment'
    return 'inline'
  }

  contentDisposition(mode: DispositionMode, originalName: string): string {
    const ascii = this.slugService.toAscii(originalName)
    const encoded = encodeURIComponent(originalName)
    return `${mode}; filename="${ascii}"; filename*=UTF-8''${encoded}`
  }
}
