/**
 * Encrypts at rest the document transcription `apiKey`.
 *
 * It was in plain text in the `doc_transcription_config` collection. The
 * `toConfigView` projection already removed it from every HTTP response, but that protects the **API** and
 * does not protect the **database** — a dump, backup, read replica or direct access
 * handed over the external API credential in the clear. It is the same decision as ADR
 * 0009, which migration 61 applied to the six `Setting` secrets; what was left
 * out was this collection, from an extension.
 *
 * Uses the application's same `secret-crypto.cipher`, and not a second
 * implementation of the format: a migration runs as a script, outside the kernel and outside
 * the DI container, and the algorithm module was split from the service
 * precisely to fit in both places.
 *
 * **Idempotent**: only touches a value that does not start with `enc:` yet. Running again
 * re-encrypts nothing.
 *
 * **The AAD must be the same as the read one**: `doc-transcription:apiKey`, as in
 * `DocTranscriptionConfigService.API_KEY_CONTEXT`. Encrypting with another context
 * writes a value the application cannot open, and the field answers empty.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/62-migrate-encrypt-doc-transcription-key.ts
 */
import { SecretMaterial } from './_shared.secret-material'
import { MigrationRunner } from '../runners/migration-runner'

/**
 * The same context as `DocTranscriptionConfigService`. Duplicated on purpose:
 * the migration cannot import the service, and a context that "follows along
 * on its own" would be one that changes the behavior of an already applied migration.
 */
const API_KEY_CONTEXT = 'doc-transcription:apiKey'

await MigrationRunner.runMigration({
  title: 'Cifra a credencial da transcricao de documentos em repouso',
  marker: 'MIGRATION_DOC_TRANSCRIPTION_KEY_ENCRYPTED_AT',
  async run({ db, logger }): Promise<string> {
    const crypto = new SecretMaterial('a credencial da transcricao')
    const configs = db.collection<Record<string, unknown>>(
      'doc_transcription_config',
    )
    const documents = await configs.find({}).toArray()

    let sealedCount = 0
    let alreadySealed = 0

    for (const document of documents) {
      const sealed = await crypto.sealField(
        configs,
        document,
        'apiKey',
        API_KEY_CONTEXT,
      )
      if (sealed === 'already') alreadySealed += 1
      if (sealed === 'sealed') sealedCount += 1
    }

    if (sealedCount === 0 && alreadySealed === 0)
      return 'nenhuma credencial gravada'

    logger.item(
      `${documents.length} config(s) de transcricao: ${sealedCount} credencial(is) cifrada(s), ${alreadySealed} ja estava(m)`,
    )
    return `${sealedCount} cifrada(s), ${alreadySealed} ja cifrada(s)`
  },
})
