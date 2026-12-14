import { STORAGE_LOCATION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, addRow, provisionTable } from '#tests/table-api-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'
import { resetIsolationSuite } from '#tests/workspace-isolation-fixtures'

/**
 * The hook signs every storage URL cited in the response text. The metadata
 * cache resolves across all environments (decision #5), and the text is written by the
 * user: whoever knew the key of a file of another environment pasted it in the
 * description and got a new signed URL for it, indefinitely.
 */
describe('E2E Presigned URL Hook', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.storages.collection().deleteMany({})
  })

  async function storage(filename: string): Promise<void> {
    await stores.storages.create({
      filename,
      mimetype: 'image/webp',
      size: 10,
      originalName: 'foto.webp',
      location: STORAGE_LOCATION.LOCAL,
    })
  }

  it('signs the key of the current plane and not that of another environment', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await storage('propria.webp')
    await storage('beta/alheia.webp')
    const base = Env.APP_SERVER_URL.concat('/storage/')
    await seedTable({
      owner: user._id,
      slug: 'com-links',
      description: `${base}propria.webp e ${base}beta/alheia.webp`,
    })

    const response = await supertest(kernel.server)
      .get('/tables/com-links')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const description: string = response.body.description
    expect(description).toMatch(/propria\.webp\?/)
    expect(description).toContain(`${base}beta/alheia.webp`)
    expect(description).not.toMatch(/alheia\.webp\?/)
  })

  /**
   * Any storage-shaped object a user stores (a field's
   * `validations[].config` is free-form) was signed by shape alone, with the
   * location it claimed, for keys of other workspaces or trashed files.
   */
  it('signs a storage-shaped object only when it is the stored document', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await storage('beta/alheia.webp')
    const real = await stores.storages
      .collection()
      .findOne({ filename: 'beta/alheia.webp' })
    const { fields } = await seedTable({ owner: user._id, slug: 'com-nos' })
    const forged = {
      _id: 'forjado',
      filename: 'beta/alheia.webp',
      mimetype: 'application/pdf',
      originalName: 'a.pdf',
      location: STORAGE_LOCATION.S3,
    }
    const genuine = { ...forged, _id: String(real?._id) }
    await stores.fields.collection().updateOne(
      { _id: fields[0]?._id },
      {
        $set: {
          validations: [
            { rule: 'forjada', config: { node: forged } },
            { rule: 'legitima', config: { node: genuine } },
          ],
        },
      },
    )

    const response = await supertest(kernel.server)
      .get('/tables/com-nos')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const text = JSON.stringify(response.body)
    const forgedOut = JSON.stringify(
      response.body.fields[0].validations[0].config.node,
    )
    expect(forgedOut).not.toContain('signature=')
    expect(text).toContain('signature=')
  })

  // The cases below came from the API suite (X-02, B-HOOK-025/026).

  it('the row attachment comes out with a signed URL that is stable within the window', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await storage('anexo.webp')
    // The attachment needs to be a completed upload of whoever writes the row.
    await stores.storages
      .collection()
      .updateOne(
        { filename: 'anexo.webp' },
        { $set: { status: 'UPLOADED', owner: user._id, trashed: false } },
      )
    const stored = await stores.storages
      .collection()
      .findOne({ filename: 'anexo.webp' })
    const table = await provisionTable(cookies, 'Com Anexo')
    await addField(cookies, table.slug, { name: 'Anexo', type: 'FILE' })
    await addRow(cookies, table.slug, {
      nome: 'x',
      anexo: [String(stored?._id)],
    })
    const read = async (): Promise<string> => {
      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/paginated`)
        .set('Cookie', cookies)
      return String(response.body.data[0].anexo[0].url)
    }

    const first = await read()
    const second = await read()

    expect(first).toMatch(/\/storage\/.+\?expires=\d+&signature=[0-9a-f]{64}$/)
    expect(second).toBe(first)
  })

  it('a /storage URL pasted in rich text comes out re-signed', async () => {
    const { cookies } = await createAuthenticatedUser()
    await storage('rico.webp')
    const table = await provisionTable(cookies, 'Rico')
    const field = await addField(cookies, table.slug, {
      name: 'Rico',
      type: 'TEXT_LONG',
      format: 'RICH_TEXT',
    })
    const row = await addRow(cookies, table.slug, {
      nome: 'rico',
      [field.slug]: '<p><img src="http://outro-host/storage/rico.webp"></p>',
    })

    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${row}`)
      .set('Cookie', cookies)

    expect(String(shown.body[field.slug])).toMatch(
      /\/storage\/rico\.webp\?expires=\d+&(amp;)?signature=/,
    )
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('a served file accepts the environment prefix and refuses traversal', async () => {
    // The prefix (`<slug>/`) is part of the key. Refusing `/` in the hook made
    // every file of a non-default environment unservable: 400 before looking.
    // 403 and not 404: the signature requirement runs **before** the lookup, and that is
    // how it should be - answering 404 here would tell the curious that that
    // file does not exist, and 403 says nothing about existence. What the
    // assertion measures is something else: the request reached the signature hook,
    // that is, the environment prefix was **not** confused with traversal.
    const naoEncontrado = await supertest(kernel.server).get(
      '/storage/alpha/0123456789abcdef0123456789abcdef.webp',
    )
    expect(naoEncontrado.statusCode).toBe(403)

    // Raw `..`: since fastify 5.12.7 (find-my-way 9.10) the router no longer
    // normalizes the segment, and the request reaches the file name guard,
    // which refuses it like the encoded traversal below.
    const crua = await supertest(kernel.server).get(
      '/storage/alpha/../beta/segredo.webp',
    )
    expect(crua.statusCode).toBe(400)
    expect(crua.body.code).toBe('INVALID_PARAMETERS')

    const travessia = await supertest(kernel.server).get(
      '/storage/alpha%2F..%2Fbeta/segredo.webp',
    )
    expect(travessia.statusCode).toBe(400)

    const fundo = await supertest(kernel.server).get(
      '/storage/a/b/c/segredo.webp',
    )
    expect(fundo.statusCode).toBe(400)
  })
})
