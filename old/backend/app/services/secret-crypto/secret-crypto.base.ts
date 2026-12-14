import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from 'node:crypto'

import { Env } from '#start/env'

/**
 * The field encryption algorithm (`backend.md` §3, `.base.ts`): the base encrypts,
 * decrypts and reads the key from `Env` (`material()`). `SecretCryptoService`
 * extends it for the application; migrations 61, 62, 77 and 81, which run as
 * a script outside the kernel, through the `SecretMaterial` of
 * `database/migrations/_shared.secret-material.ts`. A single
 * algorithm: two encryptions that
 * look alike end up diverging on a silent detail.
 *
 * Persisted format: `enc:v2:<ivBase64>:<authTagBase64>:<cipherBase64>`.
 *
 *   - **Key**: HKDF-SHA-256 (RFC 5869, `crypto.hkdfSync`) over the environment
 *     secret, with fixed `salt` and `info`. v1 used raw `SHA-256(segredo)`,
 *     which is not key derivation: it is a hash function without any domain
 *     separation, so the same secret used elsewhere in the system
 *     produced exactly the same key. The `salt`/`info` here tie the key
 *     to this use.
 *   - **AAD**: a field identifier (`context`), authenticated together with the
 *     ciphertext but not stored in it. A ciphertext copied from one field to
 *     another — from `notes` to `secret`, from the SMTP secret to the S3 one — does not
 *     open at the target, because the AAD checked on read is the target's.
 *   - **`authTagLength`** explicit on both sides: the Node doc says that for
 *     GCM the default is 16 bytes, and that `setAuthTag()` refuses a tag of a size
 *     different from the declared one. Declared, a tampered value with a short tag is
 *     refused right away, and not at `final()`.
 *
 * v1 stays readable (no AAD, SHA-256 key): an already stored vault cannot
 * become unreadable because of an upgrade. Writing is always v2.
 */

const ALGORITHM = 'aes-256-gcm'

/** The format written today. Reading accepts all of {@link FORMATS}. */
const CURRENT_VERSION = 'enc:v2'

/** Every encrypted value starts like this, in any version. */
const PREFIX = 'enc:'

/** 12 bytes: the recommended IV size for GCM. */
const IV_BYTES = 12
const KEY_BYTES = 32

/** 16 bytes (128 bits): the GCM default, and the only size accepted here. */
const AUTH_TAG_BYTES = 16

const HKDF_DIGEST = 'sha256'

/**
 * HKDF `salt` and `info`: fixed, public and versioned in the text itself.
 *
 * Neither is a secret — the HKDF salt does not need to be secret nor
 * random, it separates domains. They are what guarantee that the key derived
 * here never coincides with a key derived from the same secret for another purpose.
 * Changing either of them makes everything already written unreadable, so
 * they only change along with the format version.
 */
const HKDF_SALT = 'lowcodejs/secret-crypto/v2'
const HKDF_INFO = 'aes-256-gcm/campo-cifrado'

/**
 * The value `.env.example` ships for `PASSWORDS_ENCRYPTION_KEY`. Installs made
 * by the documented setup kept it, because the credential generator preserved
 * any non-empty key. It is public, so trying it on read leaks nothing, and it
 * is what keeps what was sealed with it readable once the generator replaces
 * it with a real key (`backend/scripts/credential-generator.sh`).
 */
export const PUBLISHED_PLACEHOLDER_KEY =
  'GENERATE_YOUR_OWN_PASSWORDS_ENCRYPTION_KEY'

/** The environment secret, and the previous one when the installation switched keys. */
export type SecretCryptoMaterial = {
  /** The secret in force: every write is done with it. */
  readonly current: string
  /** The previous secret, tried **only** on read. */
  readonly previous?: string | null
}

/** What {@link SecretCryptoBase.reseal} did with a sealed value. */
export type ResealOutcome =
  | { readonly status: 'current' }
  | { readonly status: 'unreadable' }
  | { readonly status: 'resealed'; readonly value: string }

type SealedParts = { iv: string; tag: string; data: string }

type SecretFormat = {
  derive: (secret: string) => Buffer
  /** v1 was written without AAD; checking one there would open nothing. */
  bindsContext: boolean
}

/** The format written today: HKDF key, field tied by the AAD. */
const CURRENT_FORMAT: SecretFormat = {
  // `hkdfSync` returns an `ArrayBuffer`; the cipher wants bytes.
  derive: (secret) =>
    Buffer.from(hkdfSync(HKDF_DIGEST, secret, HKDF_SALT, HKDF_INFO, KEY_BYTES)),
  bindsContext: true,
}

const FORMATS: Record<string, SecretFormat | undefined> = {
  // The v1 derivation, kept only to read what is already stored.
  'enc:v1': {
    derive: (secret) => createHash('sha256').update(secret, 'utf8').digest(),
    bindsContext: false,
  },
  [CURRENT_VERSION]: CURRENT_FORMAT,
}

export abstract class SecretCryptoBase {
  /**
   * The key in force and the previous one, from `Env`, which guarantees the current one at boot.
   * The service and the migrations read it the same way; neither falls back to
   * `COOKIE_SECRET` (`backend.md` §6, secret without a default).
   */
  protected material(): SecretCryptoMaterial {
    return {
      current: Env.PASSWORDS_ENCRYPTION_KEY,
      previous: Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS ?? null,
    }
  }

  /** Is the stored value already ciphertext? It is what makes the migration idempotent. */
  isSealed(value: string): boolean {
    return value.startsWith(PREFIX)
  }

  /** Encrypts into `enc:v2`, tied to `context` by the AAD. */
  seal(plaintext: string, context: string): string {
    const iv = randomBytes(IV_BYTES)
    const key = CURRENT_FORMAT.derive(this.material().current)
    const cipher = createCipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    })

    // The Node doc requires `setAAD()` before the first `update()`.
    cipher.setAAD(Buffer.from(context, 'utf8'))

    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ])

    return [
      CURRENT_VERSION,
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
    ].join(':')
  }

  private open(
    format: SecretFormat,
    secret: string,
    parts: SealedParts,
    context: string,
  ): string | null {
    try {
      const decipher = createDecipheriv(
        ALGORITHM,
        format.derive(secret),
        Buffer.from(parts.iv, 'base64'),
        { authTagLength: AUTH_TAG_BYTES },
      )

      if (format.bindsContext) decipher.setAAD(Buffer.from(context, 'utf8'))
      // GCM: the tag goes in before `final()`, which is where authentication fails.
      decipher.setAuthTag(Buffer.from(parts.tag, 'base64'))

      return Buffer.concat([
        decipher.update(Buffer.from(parts.data, 'base64')),
        decipher.final(),
      ]).toString('utf8')
    } catch {
      // Wrong key, AAD of another field, value tampered in the database: GCM
      // authenticates, so none of the three returns junk — all three throw here, and
      // that is what makes trying the previous key safe.
      return null
    }
  }

  /**
   * Decrypts the stored value. Returns `null` when it cannot be read.
   *
   * A value **without** the prefix comes back as is: it is legacy plain text, and it is what
   * makes the migration idempotent and the read tolerant while it has not run.
   */
  unseal(stored: string | null | undefined, context: string): string | null {
    if (stored === null || stored === undefined) return null
    if (!this.isSealed(stored)) return stored

    const parsed = this.parse(stored)
    if (!parsed) return null
    const { format, parts } = parsed

    const material = this.material()
    const secrets = [material.current]
    if (material.previous) secrets.push(material.previous)
    if (!secrets.includes(PUBLISHED_PLACEHOLDER_KEY))
      secrets.push(PUBLISHED_PLACEHOLDER_KEY)

    for (const secret of secrets) {
      const opened = this.open(format, secret, parts, context)
      if (opened !== null) return opened
    }

    return null
  }

  /**
   * Re-encrypts with the current key the value sealed with a previous one (or in the old
   * format). `current` when it already opens in today's format and key: it is what
   * makes the re-encryption migration idempotent. Plain text does not belong here: what
   * seals it are migrations 61, 62 and 77.
   */
  reseal(stored: string, context: string): ResealOutcome {
    const parsed = this.parse(stored)
    if (
      parsed?.format === CURRENT_FORMAT &&
      this.open(
        CURRENT_FORMAT,
        this.material().current,
        parsed.parts,
        context,
      ) !== null
    )
      return { status: 'current' }

    const plain = this.unseal(stored, context)
    if (plain === null) return { status: 'unreadable' }
    return { status: 'resealed', value: this.seal(plain, context) }
  }

  private parse(
    stored: string,
  ): { format: SecretFormat; parts: SealedParts } | null {
    // Base64 does not produce `:`, so an intact value has exactly five parts.
    const parts = stored.split(':')
    const [scheme, version, iv, tag, data] = parts
    if (
      parts.length !== 5 ||
      iv === undefined ||
      tag === undefined ||
      data === undefined
    )
      return null

    const format = FORMATS[`${scheme}:${version}`]
    if (!format) return null
    return { format, parts: { iv, tag, data } }
  }
}
