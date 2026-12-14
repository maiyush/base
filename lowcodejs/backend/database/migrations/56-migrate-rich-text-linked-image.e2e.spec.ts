import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A linked image (`<a><img></a>`) only works as an HTML block with a line break
 * around the image. 56 puts it in the rich text of the row, the static
 * field, the table description and the menu page.
 */
describe('migration 56: linked image in rich text', () => {
  it('breaks the line in every loader', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const linked = '<a href="/x"><img src="/i.png"></a>'
    const fixed = '<a href="/x">\n<img src="/i.png">\n</a>'
    const { insertedId: rich } = await system
      .collection('fields')
      .insertOne({ slug: 'corpo', type: 'TEXT_LONG', format: 'RICH_TEXT' })
    const { insertedId: page } = await system
      .collection('fields')
      .insertOne({ slug: 'aviso', htmlContent: linked })
    const { insertedId: table } = await system
      .collection('tables')
      .insertOne({ slug: 'posts', fields: [rich], description: linked })
    const { insertedId: menu } = await system
      .collection('menus')
      .insertOne({ html: linked })
    await data
      .collection('posts')
      .insertMany([{ corpo: linked }, { corpo: 'sem imagem' }])

    const result = await MigrationScriptHelper.runMigrationScript(
      '56-migrate-rich-text-linked-image',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('posts')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(rows).toEqual([{ corpo: fixed }, { corpo: 'sem imagem' }])
    expect(
      (await system.collection('fields').findOne({ _id: page }))?.htmlContent,
    ).toBe(fixed)
    expect(
      (await system.collection('tables').findOne({ _id: table }))?.description,
    ).toBe(fixed)
    expect(
      (await system.collection('menus').findOne({ _id: menu }))?.html,
    ).toBe(fixed)
  })
})
