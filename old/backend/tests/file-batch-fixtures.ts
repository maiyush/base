import { readFileSync } from 'node:fs'

import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'

import { kernel } from '#start/kernel'
import { itemAt } from '#tests/item-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * Fixtures of the bulk file upload (`/tables/:slug/rows/imports/files`):
 * the three actions (archive, commit, status) start from the same table and the same
 * `.zip`.
 */
const FIXTURE = new URL('./fixtures/attachments-batch.zip', import.meta.url)

/** The example `.zip`: 8 entries, 4 useful. */
export function archive(): Buffer {
  return readFileSync(FIXTURE)
}

/** Uploads the `.zip` fixture to the route that opens the batch session. */
export function uploadArchive(
  slug: string,
  cookies: string[],
  filename = 'attachments-batch.zip',
): supertest.Test {
  return supertest(kernel.server)
    .post(`/tables/${slug}/rows/imports/files/archive`)
    .set('Cookie', cookies)
    .attach('file', archive(), filename)
}

/** A table with a text field and an attachment field — the minimum the batch requires. */
export async function seedBatchTable(owner: string): Promise<{
  slug: string
  titleFieldId: string
  fileFieldId: string
}> {
  const { table, fields } = await seedTable({
    owner,
    slug: 'documentos',
    name: 'Documentos',
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Anexo',
        slug: 'anexo',
        type: FIELD_TYPE.FILE,
      }),
    ],
  })

  return {
    slug: table.slug,
    titleFieldId: itemAt(fields, 0)._id.toString(),
    fileFieldId: itemAt(fields, 1)._id.toString(),
  }
}
