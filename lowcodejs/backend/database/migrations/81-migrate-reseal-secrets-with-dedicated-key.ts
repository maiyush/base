/**
 * Re-encrypts with `PASSWORDS_ENCRYPTION_KEY` every field sealed with another key.
 *
 * Until now, without the dedicated key the encryption fell back to `COOKIE_SECRET`, and what
 * was written that way only opened with it. The dedicated key became
 * required (`backend.md` §6, secret without a default) and the cookie stopped
 * encrypting. Expand, migrate, contract:
 *
 *   - expand: the operator sets the dedicated key and, if the installation fell into the
 *     fallback, `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` with the `COOKIE_SECRET` of
 *     that time (`credential-generator.sh` does this on its own). The read tries
 *     both;
 *   - migrate: this migration re-encrypts each field with the current one (`enc:v1`
 *     also moves up to `enc:v2`);
 *   - contract: the operator removes `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` from `.env`.
 *
 * A field no known key opens stays as is, and the marker is not
 * written: the migration runs again on the next boot, after the operator
 * sets the previous key. Nothing is deleted.
 *
 * **The contexts (AAD) are the read ones**, duplicated on purpose: the
 * migration does not import the service (see 61, 62 and 77).
 *
 * **Idempotent**: a value already under the current key and format is not touched.
 *
 *   Docker: runs in the post-deploy (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/81-migrate-reseal-secrets-with-dedicated-key.ts
 */
import type { Document, WithId } from 'mongodb'

import { SecretMaterial } from './_shared.secret-material'
import { MigrationRunner } from '../runners/migration-runner'

type SealedField = {
  readonly field: string
  readonly context: (document: WithId<Document>) => string
}

/** Collection → sealed fields and the AAD of each one. */
const SEALED_FIELDS: Record<string, ReadonlyArray<SealedField>> = {
  // `SettingService.secretContext()`; the list is the one in `SETTING_SECRET_FIELDS`.
  settings: [
    'STORAGE_ACCESS_KEY',
    'STORAGE_SECRET_KEY',
    'EMAIL_PROVIDER_PASSWORD',
    'MCP_SERVER_TOKEN',
    'LLM_API_KEY',
    'OPENAI_API_KEY',
  ].map((field) => ({ field, context: () => `setting:${field}` })),
  // `DocTranscriptionConfigService.API_KEY_CONTEXT`.
  doc_transcription_config: [
    { field: 'apiKey', context: () => 'doc-transcription:apiKey' },
  ],
  // `connection-store.service.ts`, `URL_CONTEXT`.
  'import-connections': [
    { field: 'url', context: () => 'import-connection:url' },
  ],
  // `PasswordEntryBase.context()`: channel + field.
  password_entries: ['secret', 'notes'].map((field) => ({
    field,
    context: (document) => `senhas:${String(document.channel)}:${field}`,
  })),
}

await MigrationRunner.runMigration({
  title: 'Recifra os segredos em repouso com a PASSWORDS_ENCRYPTION_KEY',
  marker: 'MIGRATION_SECRETS_RESEALED_WITH_DEDICATED_KEY_AT',
  async run({ db, logger }) {
    const crypto = new SecretMaterial('os segredos em repouso')
    const counts = { resealed: 0, current: 0, unreadable: 0 }

    for (const [name, fields] of Object.entries(SEALED_FIELDS)) {
      const collection = db.collection(name)
      const documents = await collection.find({}).toArray()

      for (const document of documents) {
        for (const { field, context } of fields) {
          const outcome = await crypto.resealField(
            collection,
            document,
            field,
            context(document),
          )
          if (outcome === 'empty') continue
          counts[outcome] += 1
          if (outcome === 'unreadable')
            logger.item(`${name} ${String(document._id)}.${field}: ilegivel`)
        }
      }
    }

    const summary = `${counts.resealed} recifrado(s), ${counts.current} ja na chave atual, ${counts.unreadable} ilegivel(is)`
    if (counts.unreadable === 0) return summary

    return {
      summary: `${summary}: defina PASSWORDS_ENCRYPTION_KEY_PREVIOUS com a chave antiga (o COOKIE_SECRET de antes, se a instalacao nao tinha a chave dedicada) e rode de novo`,
      keepPending: true,
    }
  },
})
