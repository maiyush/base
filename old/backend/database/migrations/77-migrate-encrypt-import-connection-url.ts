/**
 * Encrypts at rest the source URL of the installation-import connections.
 *
 * The URL carries the user and password of another MongoDB, and it was stored
 * in clear text in `import-connections`: a dump, backup or replica of the
 * system database without the API's environment handed over working
 * credentials of other installations. The application now writes it
 * sealed; this seals the rows saved before.
 *
 * Same `secret-crypto` cipher as the application (see migration 61), and the
 * same AAD it reads with: `import-connection:url`, as in
 * `MongoConnectionStoreService`.
 *
 * **Idempotent**: only a value that does not start with `enc:` is touched, one
 * document at a time.
 *
 *   Docker: runs on boot via `scripts/migrations/77-migrate-encrypt-import-connection-url.sh`.
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/77-migrate-encrypt-import-connection-url.ts
 */
import { SecretMaterial } from './_shared.secret-material'
import { MigrationRunner } from '../runners/migration-runner'

/** Duplicated on purpose: a migration does not import the service. */
const URL_CONTEXT = 'import-connection:url'

await MigrationRunner.runMigration({
  title: 'Cifra a URL das conexoes de origem do import de instalacao',
  marker: 'MIGRATION_IMPORT_CONNECTION_URL_ENCRYPTED_AT',
  async run({ db, logger }): Promise<string> {
    const crypto = new SecretMaterial('a URL das conexoes de origem')
    const connections =
      db.collection<Record<string, unknown>>('import-connections')
    const documents = await connections.find({}).toArray()

    let sealedCount = 0
    let alreadySealed = 0
    for (const document of documents) {
      const sealed = await crypto.sealField(
        connections,
        document,
        'url',
        URL_CONTEXT,
      )
      if (sealed === 'already') alreadySealed += 1
      if (sealed === 'sealed') sealedCount += 1
    }

    if (sealedCount === 0 && alreadySealed === 0) return 'nenhuma conexao'

    logger.item(
      `${documents.length} conexao(oes): ${sealedCount} cifrada(s), ${alreadySealed} ja estava(m)`,
    )
    return `${sealedCount} cifrada(s), ${alreadySealed} ja cifrada(s)`
  },
})
