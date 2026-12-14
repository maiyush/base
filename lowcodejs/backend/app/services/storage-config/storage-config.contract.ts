import type { S3Client } from '@aws-sdk/client-s3'
import type { TStorageLocation } from '@lowcodejs/shared'

/**
 * Storage driver. It is the same set as `TStorageLocation` (where the binary
 * lives), which was declared twice: changing one without the other left the
 * facade dispatching on a value the record never produces.
 */
export type StorageDriver = TStorageLocation

export type StorageMeta = {
  /** `_id` of the Storage document; the signed URL hook checks the node by it. */
  readonly _id?: string
  readonly originalName: string
  readonly mimetype: string
  readonly location: TStorageLocation
}

export type DispositionMode = 'inline' | 'attachment'

/**
 * What can be displayed **on the API origin** without becoming a script vector.
 *
 * Without `image/svg+xml`: SVG is an XML document that runs script, and it comes from the
 * same host that serves the API. `text/html` for the same reason, even more so.
 *
 * It lives here, not in the hook, because the decision has two consumers: the
 * local driver hook and the S3 driver presign. While it lived only in the hook, S3 kept
 * the old rule -- `inline` by default and without an allowlist -- and the same file
 * the local one refused to display, S3 displayed.
 */
export const INLINE_MIMETYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/tiff',
])

export type SignedUrlInput = {
  /** An absolute path on the API itself, starting with `/`. */
  readonly path: string
  readonly expiresIn: number
  readonly query?: Record<string, string>
  /**
   * Rounds the expiry up to the next closed window, so that the same
   * key generates the same URL within it. Without this, a new URL on every request
   * kills the browser image cache.
   */
  readonly stable?: boolean
}

/** What the S3 "Testar conexão" checks, before writing to the Setting. */
export type S3ProbeInput = {
  readonly endpoint: string | null
  readonly region: string | null
  readonly bucket: string
  readonly accessKey: string
  readonly secretKey: string
}

export type S3ProbeResult =
  | 'OK'
  | 'BUCKET_NOT_FOUND'
  | 'ACCESS_DENIED'
  | 'ENDPOINT_REJECTED'
  | 'UNREACHABLE'

/**
 * Resolution of driver, path, key, signed URL and S3 client of the current
 * workspace: what used to be loose functions and module caches, in a single
 * service.
 */
export abstract class StorageConfigContract {
  /**
   * Configured driver **of the current workspace**. Async because it reads the
   * environment Setting; each customer points to their own S3. There is no
   * copy in `process.env`: it is process-global, the configuration is per
   * environment.
   */
  abstract driver(): Promise<StorageDriver>

  /** Raiz do storage local (`<cwd>/_storage`). */
  abstract localPath(): string

  /** Absolute path of a file in the local storage. */
  abstract localFilePath(filename: string): string

  /** Public URL of an object. */
  abstract url(key: string): string

  /**
   * Target key of a new file. The name **is** the key (path on
   * disk, key on S3, URL path), so it carries the environment prefix and
   * 16 random bytes — without that the environments would share a flat namespace.
   *
   * An optimizable image is already born with a `.webp` extension: the conversion happens in the
   * queue, after the upload, and changing the key afterwards would invalidate every URL already
   * issued.
   */
  abstract buildKey(input: {
    originalName: string
    mimetype: string
    staticName?: string
  }): string

  /**
   * Cap of an upload, in bytes, coming from the environment Setting.
   *
   * It lives here, not in each use-case, because **two** check it: the
   * `create`, against the declared size, and the `complete`, against what the
   * target reported. Injecting the Setting contract into a storage use-case only
   * to read this number also dragged into the route, in the generated document, the
   * Setup Wizard error codes.
   */
  abstract maxUploadSize(): Promise<number>

  /**
   * Extension of the name sent by the client, already sanitized.
   *
   * What does not look like an extension becomes `bin`: `nota.php/../../boot.js` had
   * `split('.').pop()` equal to `php/../../boot.js`, and the extension goes into the
   * key, which **is** the path on disk. It is also what the
   * `FILE_UPLOAD_ACCEPTED` allowlist checks, so the rule is the same at both points.
   */
  abstract safeExtension(originalName: string): string

  /**
   * Is the key one of the five visual identity files?
   *
   * They are the only names the client can choose (`STATIC_KEY_NAMES`), and they are
   * public by design: the login screen, which has no session, loads the logo and
   * background. That is why they stay out of the signature requirement -- otherwise
   * the visual identity would vanish from the entry screen, which is the first place where
   * someone notices.
   */
  abstract isBrandingKey(key: string): boolean

  /** An image the optimization queue converts to WebP. */
  abstract isOptimizableImage(mimetype: string): boolean

  /**
   * The mimetype deduced from the file name.
   *
   * It exists for the file that comes out of a `.zip`, where there is no browser
   * to inform it -- the rest of the platform receives it through multipart.
   * Unknown becomes `application/octet-stream`.
   */
  abstract mimetypeFor(filename: string): string

  /** Directory of the parts of an ongoing local upload. */
  abstract localUploadPath(uploadId: string): string

  /**
   * An absolute URL on the API itself, signed by HMAC and with expiry. It is what
   * gives the local driver the same contract as the S3 presigned one: the client receives
   * a URL and does `PUT`/`GET` on it without knowing who is on the other side.
   */
  abstract signedUrl(input: SignedUrlInput): string

  /** Checks the signature and expiry of a URL issued by `signedUrl`. */
  abstract verifySignedUrl(
    path: string,
    query: Record<string, string | undefined>,
  ): boolean

  /**
   * Signing instant moved back to the start of the current window. The
   * S3 presigned one carries the date in its own payload, so fixing it is the
   * only way for the URL to repeat within the window.
   */
  abstract stableSigningDate(): Date

  /** S3 client of the current workspace, memoized by credential. */
  abstract s3Client(): Promise<S3Client>

  /**
   * A `HeadBucket` with the given values, without cache and without writing anything.
   * Goes through the same SSRF guard as `s3Client()`.
   */
  abstract probeS3(input: S3ProbeInput): Promise<S3ProbeResult>

  /**
   * Fingerprint of the current S3 client (endpoint + credential + region).
   *
   * It is what separates two environments whose bucket has the same **name** on different
   * accounts: a cache keyed only by bucket name handed the second
   * environment the effect already applied on the first.
   */
  abstract clientFingerprint(): Promise<string>

  /** Bucket S3 do workspace corrente. */
  abstract bucket(): Promise<string>

  /** S3 endpoint of the current workspace (empty uses the AWS default). */
  abstract endpoint(): Promise<string | undefined>

  /** `Content-Disposition` header with ASCII fallback and the UTF-8 version. */
  /**
   * `attachment` by default; `inline` only when the caller asks **and** the type
   * is in the allowlist (`INLINE_MIMETYPES`).
   *
   * `wantsInline` already comes resolved by the caller because each driver finds out the
   * intent differently: the local one reads `?download=` from the URL, S3 receives a
   * boolean in the presign input.
   */
  abstract resolveDisposition(
    wantsInline: boolean,
    mimetype: string | null | undefined,
  ): DispositionMode

  abstract contentDisposition(
    mode: DispositionMode,
    originalName: string,
  ): string
}
