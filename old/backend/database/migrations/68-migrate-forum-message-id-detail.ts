/**
 * Corrective for the forum model: the messages' `mensagem-id` subfield was born
 * NOBODY in the three contexts, and field visibility removed it from the response for
 * whoever is not privileged. It is by that id that the screen replies and reacts to a
 * message, so the forum had neither reply nor reaction for the regular member.
 *
 * Opens only the `detail` context (the new model is born like that). Idempotent: only
 * touches a `mensagem-id` field whose `detail` is still NOBODY.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/68-migrate-forum-message-id-detail.ts
 */
import { MigrationRunner } from '../runners/migration-runner'

await MigrationRunner.runMigration({
  title: 'ID da mensagem do fórum visível no detalhe',
  marker: 'MIGRATION_FORUM_MESSAGE_ID_DETAIL_AT',
  async run({ db }): Promise<string> {
    const result = await db.collection('fields').updateMany(
      { slug: 'mensagem-id', 'permissions.detail.kind': 'NOBODY' },
      {
        $set: {
          'permissions.detail': { kind: 'PUBLIC', group: null },
          updatedAt: new Date(),
        },
      },
    )

    if (result.modifiedCount === 0) return 'nenhum campo a corrigir'
    return `${result.modifiedCount} campo(s) mensagem-id liberado(s) no detalhe`
  },
})
