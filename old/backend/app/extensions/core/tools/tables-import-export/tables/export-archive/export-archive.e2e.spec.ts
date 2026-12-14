import { FIELD_TYPE, TABLE_PERMISSION, FieldPresets } from '@lowcodejs/shared'
import JSZip from 'jszip'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  grantGroup,
  rowCollection,
  seedTable,
  seedTableWithGroup,
} from '#tests/table-seed-fixtures'
import {
  completeUpload,
  sendPart,
  setInstanceSetting,
  startUpload,
} from '#tests/upload-fixtures'

/** Uploads a file through the real flow and returns the `_id` of the storage record. */
async function upload(
  cookies: Array<string>,
  fileName: string,
  content: string,
): Promise<string> {
  const bytes = Buffer.from(content)
  const created = await startUpload(cookies, {
    fileName,
    mimeType: 'text/plain',
    size: bytes.length,
  })
  const sent = await sendPart(created.body.parts[0].url, bytes)
  const done = await completeUpload(cookies, created.body.file._id, [
    { partNumber: 1, eTag: sent.body.eTag },
  ])
  expect(done.statusCode).toBe(200)
  return String(created.body.file._id)
}

async function exportArchive(
  cookies: Array<string>,
  body: Record<string, unknown>,
): Promise<supertest.Response> {
  return supertest(kernel.server)
    .post('/tools/export-table/archive')
    .set('Cookie', cookies)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Array<Buffer> = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => done(null, Buffer.concat(chunks)))
    })
    .send(body)
}

/**
 * The tables export only carried the structure and the values: the FILE field stayed
 * out and the binary never left. The `/tools/export-table/archive` route returns
 * a zip with the package, the link of each attachment and the binaries.
 */
describe('E2E Export Table Archive Controller', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await stores.storages.collection().deleteMany({})
    await cleanDynamicCollections()
    // The upload only accepts the extension allowed in the installation Setting.
    await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'txt' })
  })

  it('carries the package, the link and the attachment binaries in a zip', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Anexos',
          slug: 'anexos',
          type: FIELD_TYPE.FILE,
          multiple: true,
        }),
      ],
    })
    const first = await upload(cookies, 'contrato.txt', 'conteudo do contrato')
    const second = await upload(cookies, 'foto.txt', 'conteudo da foto')
    const inserted = await (
      await rowCollection(table)
    ).insertOne({ nome: 'Ana', anexos: [first, second] })

    const response = await exportArchive(cookies, {
      slug: table.slug,
      exportType: 'data',
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('application/zip')
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="products-data-\d{4}-\d{2}-\d{2}\.zip"$/,
    )
    expect(response.headers['x-export-files-included']).toBe('2')
    expect(response.headers['x-export-files-skipped']).toBe('0')

    const zip = await JSZip.loadAsync(response.body)
    const rowId = String(inserted.insertedId)
    const contract = `arquivos/${table.slug}/${rowId}/anexos/contrato.txt`
    expect(await zip.file(contract)?.async('string')).toBe(
      'conteudo do contrato',
    )
    expect(
      await zip
        .file(`arquivos/${table.slug}/${rowId}/anexos/foto.txt`)
        ?.async('string'),
    ).toBe('conteudo da foto')

    const pack = JSON.parse(
      (await zip.file('pacote.json')?.async('string')) ?? '',
    )
    expect(pack.tables[0].data.rows[0].nome).toBe('Ana')
    // The package stays importable: the FILE field value does not travel in it.
    expect(pack.tables[0].data.rows[0].anexos).toBeUndefined()

    const manifest = JSON.parse(
      (await zip.file('arquivos.json')?.async('string')) ?? '',
    )
    expect(manifest.files).toHaveLength(2)
    expect(manifest.files[0]).toMatchObject({
      tableSlug: table.slug,
      rowId,
      fieldSlug: 'anexos',
      path: contract,
      originalName: 'contrato.txt',
      size: 'conteudo do contrato'.length,
    })
  })

  it('carries the attachments of every field of the row, including those of group items', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { table } = await seedTableWithGroup({
      owner: user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Capa',
          slug: 'capa',
          type: FIELD_TYPE.FILE,
        }),
        fieldPayload({
          name: 'Anexos',
          slug: 'anexos',
          type: FIELD_TYPE.FILE,
          multiple: true,
        }),
      ],
      group: {
        slug: 'etapas',
        name: 'Etapas',
        fields: [
          fieldPayload({
            name: 'Comprovante',
            slug: 'comprovante',
            type: FIELD_TYPE.FILE,
            multiple: true,
          }),
        ],
      },
    })
    const capa = await upload(cookies, 'capa.txt', 'capa')
    const attachment = await upload(cookies, 'anexo.txt', 'anexo')
    const firstValue = await upload(cookies, 'recibo-1.txt', 'recibo um')
    const secondValue = await upload(cookies, 'recibo-2.txt', 'recibo dois')
    const inserted = await (
      await rowCollection(table)
    ).insertOne({
      nome: 'Ana',
      capa: [capa],
      anexos: [attachment],
      etapas: [{ comprovante: [firstValue] }, { comprovante: [secondValue] }],
    })

    const response = await exportArchive(cookies, {
      slug: table.slug,
      exportType: 'full',
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['x-export-files-included']).toBe('4')
    const zip = await JSZip.loadAsync(response.body)
    const base = `arquivos/${table.slug}/${String(inserted.insertedId)}`
    expect(await zip.file(`${base}/capa/capa.txt`)?.async('string')).toBe(
      'capa',
    )
    expect(await zip.file(`${base}/anexos/anexo.txt`)?.async('string')).toBe(
      'anexo',
    )
    // The group item gets an `_id` on write: the path carries that id.
    const manifest = JSON.parse(
      (await zip.file('arquivos.json')?.async('string')) ?? '',
    )
    const items: Array<{
      groupItem: string
      path: string
      originalName: string
    }> = manifest.files.filter(
      (file: { fieldSlug: string }) => file.fieldSlug === 'comprovante',
    )
    expect(items.map((item) => item.originalName)).toEqual([
      'recibo-1.txt',
      'recibo-2.txt',
    ])
    expect(new Set(items.map((item) => item.groupItem)).size).toBe(2)
    for (const item of items) {
      expect(item.path).toBe(
        `${base}/${item.groupItem}/comprovante/${item.originalName}`,
      )
    }
    expect(await zip.file(items[0]?.path ?? '')?.async('string')).toBe(
      'recibo um',
    )
    expect(await zip.file(items[1]?.path ?? '')?.async('string')).toBe(
      'recibo dois',
    )
  })

  it('refuses the structure-only export: an attachment is a row value', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })

    const response = await supertest(kernel.server)
      .post('/tools/export-table/archive')
      .set('Cookie', cookies)
      .send({ slug: 'products', exportType: 'structure' })

    expect(response.statusCode).toBe(422)
  })

  it('does not carry the attachment of a hidden field for whoever cannot see the field', async () => {
    const owner = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: owner.user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Sigiloso',
          slug: 'sigiloso',
          type: FIELD_TYPE.FILE,
          multiple: true,
          // Invisible in the detail: it is the context the export projects.
          permissions: FieldPresets.permissions(false, false, false),
        }),
      ],
    })
    const secret = await upload(owner.cookies, 'segredo.txt', 'confidencial')
    await (
      await rowCollection(table)
    ).insertOne({ nome: 'Ana', sigiloso: [secret] })

    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'exportador-anexos',
      groupName: 'Exportador',
      email: 'exportador-anexos@lowcodejs.test',
      permissionSlugs: [
        'USE_TABLE_IMPORT_EXPORT',
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ],
    })
    await grantGroup(String(table._id), 'exportador-anexos', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
    ])

    const response = await exportArchive(reader.cookies, {
      slug: table.slug,
      exportType: 'data',
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['x-export-files-included']).toBe('0')
    const zip = await JSZip.loadAsync(response.body)
    expect(
      Object.keys(zip.files).filter((n) => n.startsWith('arquivos/')),
    ).toEqual([])
  })

  it('refuses to export a table the actor does not see', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })
    const intruso = await createAuthenticatedUserInGroup({
      groupSlug: 'exportador-anexos-sem-acesso',
      groupName: 'Exportador',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'exportador-anexos-sem-acesso@lowcodejs.test',
    })

    const exportAs = (slug: string): supertest.Test =>
      supertest(kernel.server)
        .post('/tools/export-table/archive')
        .set('Cookie', intruso.cookies)
        .send({ slug, exportType: 'data' })
    const response = await exportAs('products')
    const missing = await exportAs('nao-existe-exp')

    // backend.md §4.6: a table the actor cannot see answers like a missing slug.
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
    expect(response.body.message).toBe(missing.body.message)
    expect(missing.body.code).toBe('TABLE_NOT_FOUND')
  })
})
