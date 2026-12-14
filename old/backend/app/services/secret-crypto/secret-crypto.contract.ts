/**
 * AES-256-GCM symmetric encryption of the system secret fields: the six
 * `Setting` secrets (S3 credential, SMTP password, LLM keys, MCP
 * token) and the `secret`/`notes` fields of the Senhas (passwords) module vault.
 *
 * Goal: **protection at rest**. A Mongo dump, backup and replica are
 * unreadable without the key, which never lives in the database — it comes from
 * `PASSWORDS_ENCRYPTION_KEY` through HKDF-SHA-256.
 *
 * What it is **not**: end-to-end encryption. The server sees the plaintext at
 * runtime — it needs it to sign on S3, authenticate on SMTP and show the
 * password to an authorized member. Whoever has the key and the database has everything.
 *
 * Persisted format: `enc:v2:<ivBase64>:<authTagBase64>:<cipherBase64>`. The
 * algorithm is in `secret-crypto.base.ts`, which migration 61
 * also uses.
 */
export abstract class SecretCryptoContract {
  /**
   * Encrypts `plain`, tied to `context`.
   *
   * `context` identifies the field (`setting:LLM_API_KEY`,
   * `senhas:<canal>:secret`) and goes in as AAD: it is authenticated together with the
   * ciphertext, but not stored in it. A ciphertext moved from one field to
   * another does not open at the target.
   *
   * `null` goes in and out as `null`: an empty optional field does not become ciphertext.
   */
  abstract encrypt(plain: string, context: string): string
  abstract encrypt(plain: string | null, context: string): string | null

  /**
   * Decrypts the stored value, with the same `context` as the write.
   *
   * Returns `null` when the value is absent **or when it cannot be
   * decrypted** — key changed, `context` of another field, byte tampered in the
   * database. It does not throw: a corrupted entry in a vault of fifty would make the
   * whole listing a 500, and the right answer is the entry showing empty with
   * the warning in the log.
   *
   * A value **without** the `enc:` prefix comes back as is — it is legacy plain text, from
   * before migration 61.
   */
  abstract decrypt(
    stored: string | null | undefined,
    context: string,
  ): string | null
}
