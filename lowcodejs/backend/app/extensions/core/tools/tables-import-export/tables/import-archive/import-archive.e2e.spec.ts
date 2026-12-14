import { FIELD_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import JSZip from 'jszip'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import StorageService from '#services/storage/storage.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'
import {
  completeUpload,
  sendPart,
  setInstanceSetting,
  startUpload,
} from '#tests/upload-fixtures'

/** Sobe um arquivo pelo fluxo real e devolve o `_id` do registro de storage. */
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
  slug: string,
): Promise<Buffer> {
  const response = await supertest(kernel.server)
    .post('/tools/export-table/archive')
    .set('Cookie', cookies)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Array<Buffer> = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => done(null, Buffer.concat(chunks)))
    })
    .send({ slug, exportType: 'full' })
  expect(response.statusCode).toBe(200)
  return response.body
}

function importArchive(
  cookies: Array<string>,
  archive: Buffer,
  options: Record<string, unknown>,
): supertest.Test {
  return supertest(kernel.server)
    .post('/tools/import-table/archive')
    .set('Cookie', cookies)
    .field('options', JSON.stringify(options))
    .attach('file', archive, 'export.zip')
}

/**
 * O zip de "Exportar com arquivos" voltava sem os anexos: a tela so aceitava
 * o JSON e o campo FILE chegava vazio (auditoria 2026-10-26, Top 10).
 */
describe('E2E Import Table Archive Controller', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.menus.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await stores.storages.collection().deleteMany({})
    await cleanDynamicCollections()
    await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'txt' })
  })

  it('devolve os anexos do zip às linhas importadas, em storages novos', async () => {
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
    const original = await upload(
      cookies,
      'contrato.txt',
      'conteudo do contrato',
    )
    await (
      await rowCollection(table)
    ).insertOne({
      nome: 'Ana',
      anexos: [original],
    })
    const archive = await exportArchive(cookies, table.slug)

    const response = await importArchive(cookies, archive, {
      tables: [{ slug: table.slug, name: 'Produtos restaurados' }],
    })

    expect(response.statusCode).toBe(201)
    expect(response.body.importedRows).toBe(1)
    expect(response.body.restoredFiles).toBe(1)
    expect(response.body.skippedFiles).toBe(0)

    const imported = await orFail(
      stores.tables.read({ slug: response.body.slug }),
    )
    const [row] = await (await rowCollection(imported)).find({}).toArray()
    expect(row?.nome).toBe('Ana')
    expect(row?.anexos).toHaveLength(1)
    const restored = String(row?.anexos[0])
    expect(restored).not.toBe(original)

    const storage = getInstanceByToken(StorageService)
    const bytes = await storage.readBuffer(restored)
    expect(bytes?.toString('utf8')).toBe('conteudo do contrato')
  })

  it('400 IMPORT_ARCHIVE_PACKAGE_INVALID quando o zip não traz o pacote', async () => {
    const { cookies } = await createAuthenticatedUser()
    const zip = new JSZip()
    zip.file('qualquer.txt', 'nada')
    const archive = await zip.generateAsync({ type: 'nodebuffer' })

    const response = await importArchive(cookies, archive, {})

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('IMPORT_ARCHIVE_PACKAGE_INVALID')
  })

  it('o import recusado apaga os storages que o zip gravou', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      fields: [
        fieldPayload({
          name: 'Anexos',
          slug: 'anexos',
          type: FIELD_TYPE.FILE,
          multiple: true,
        }),
      ],
    })
    const original = await upload(cookies, 'nota.txt', 'nota')
    await (await rowCollection(table)).insertOne({ anexos: [original] })
    const archive = await exportArchive(cookies, table.slug)

    // Sem renomear, o slug da tabela ja existe: o import recusa por conflito.
    const response = await importArchive(cookies, archive, {})

    expect(response.statusCode).toBeGreaterThanOrEqual(400)
    expect(await stores.storages.collection().countDocuments({})).toBe(1)
  })
})
