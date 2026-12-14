/**
 * Encrypts at rest the six secrets of the `Setting` document.
 *
 * They were in plain text, and ADR 0001 recorded that as a decision: the
 * protection would be `select: false` in the schema, an allowlist in the response and
 * route segregation. That defense covers the **API** and does not cover the **database** — a dump, a
 * backup, a read replica or direct access handed over the S3 credential,
 * the SMTP password and the LLM keys in the clear. ADR 0009 supersedes 0001.
 *
 * Uses the application's same `secret-crypto.cipher`, and not a second
 * implementation of the format: a migration runs as a script, outside the kernel and outside
 * the DI container, and the algorithm module was split from the service
 * precisely to fit in both places. Two encryptions that look alike
 * diverge on a silent detail, and the detail here is the AAD.
 *
 * **Idempotent**: only touches a value that does not start with `enc:` yet. Running again
 * re-encrypts nothing, and a crash midway leaves the rest for the next run —
 * each key is written on its own.
 *
 * **The AAD must be the same as the read one**: `setting:<KEY>`, as in
 * `SettingService.secretContext()`. Encrypting with another context writes a value
 * the application cannot open.
 *
 *   Docker: runs on boot through `scripts/migrations/61-migrate-encrypt-setting-secrets.sh`
 *   (idempotent through the marker and the `enc:` prefix).
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/61-migrate-encrypt-setting-secrets.ts
 */
import { SecretMaterial } from './_shared.secret-material'
import { MigrationRunner } from '../runners/migration-runner'

/**
 * The document's six credentials. The list is the same as
 * `SETTING_SECRET_FIELDS` (`shared/src/records/setting.ts`); duplicating it here is
 * deliberate — the migration cannot import the service, and a list that
 * "follows along on its own" would be one that changes the behavior of an already
 * applied migration.
 */
const SECRET_KEYS = [
  'STORAGE_ACCESS_KEY',
  'STORAGE_SECRET_KEY',
  'EMAIL_PROVIDER_PASSWORD',
  'MCP_SERVER_TOKEN',
  'LLM_API_KEY',
  'OPENAI_API_KEY',
] as const

class MigrateEncryptSettingSecrets {
  /** The same context `SettingService.secretContext()` uses on read. */
  static secretContext(key: string): string {
    return `setting:${key}`
  }
}

await MigrationRunner.runMigration({
  title: 'Cifra os segredos do Setting em repouso',
  marker: 'MIGRATION_SETTING_SECRETS_ENCRYPTED_AT',
  async run({ db, logger }): Promise<string> {
    const crypto = new SecretMaterial('os segredos do Setting')
    const settings = db.collection<Record<string, unknown>>('settings')
    const documents = await settings.find({}).toArray()

    let sealedCount = 0
    let alreadySealed = 0

    for (const document of documents) {
      // One key at a time, and not a `$set` with all six: if the process dies
      // midway, what was already encrypted stays encrypted and the rest is left for the next
      // run. With the single `$set`, a failure between building and writing lost
      // everything the round had done.
      for (const field of SECRET_KEYS) {
        const sealed = await crypto.sealField(
          settings,
          document,
          field,
          MigrateEncryptSettingSecrets.secretContext(field),
        )
        if (sealed === 'already') alreadySealed += 1
        if (sealed === 'sealed') sealedCount += 1
      }
    }

    if (sealedCount === 0 && alreadySealed === 0)
      return 'nenhum segredo gravado'

    logger.item(
      `${documents.length} documento(s) de Setting: ${sealedCount} segredo(s) cifrado(s), ${alreadySealed} ja estava(m)`,
    )
    return `${sealedCount} cifrado(s), ${alreadySealed} ja cifrado(s)`
  },
})
