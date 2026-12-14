import { FIELD_TYPE, STORAGE_LOCATION } from '@lowcodejs/shared'
import supertest from 'supertest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * A table in the shape of the Documents layout (Nome, Arquivo, Pastas), with
 * the owner signed in: the base of the favorite, history and version specs.
 */
export async function seedFilesTable(): Promise<{
  cookies: string[]
  userId: string
  slug: string
  fileFieldId: string
  /** A finished upload of the account itself. */
  upload: (name: string) => Promise<string>
  /** A row through the API, with the file `storage` when given. */
  createRow: (nome: string, storage?: string) => Promise<string>
}> {
  const { cookies, user } = await createAuthenticatedUser()
  const userId = user._id.toString()
  const { table, fields } = await seedTable({
    owner: userId,
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Arquivo',
        slug: 'arquivo',
        type: FIELD_TYPE.FILE,
      }),
      fieldPayload({
        name: 'Pastas',
        slug: 'pastas',
        type: FIELD_TYPE.CATEGORY,
        multiple: true,
        category: [{ id: 'artigos', label: 'Artigos', children: [] }],
      }),
    ],
  })
  const fileField = fields.find((field) => field.slug === 'arquivo')

  async function upload(name: string): Promise<string> {
    const storage = await stores.storages.create({
      filename: name,
      mimetype: 'application/pdf',
      originalName: name,
      size: 10,
      location: STORAGE_LOCATION.LOCAL,
      owner: user._id,
    })
    return storage._id.toString()
  }

  async function createRow(nome: string, storage?: string): Promise<string> {
    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome, ...(storage && { arquivo: [storage] }) })
    return String(response.body._id)
  }

  return {
    cookies,
    userId,
    slug: table.slug,
    fileFieldId: String(fileField?._id),
    upload,
    createRow,
  }
}
