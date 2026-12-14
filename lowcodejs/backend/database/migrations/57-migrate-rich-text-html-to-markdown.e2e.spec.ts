import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * Legacy rich text (HTML with a block tag) becomes markdown; what is already
 * markdown is not touched (converting again would escape the `**`).
 */
describe('migration 57: rich text from HTML to markdown', () => {
  it('converts the block HTML and leaves the markdown', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const { insertedId: rich } = await system
      .collection('fields')
      .insertOne({ slug: 'corpo', type: 'TEXT_LONG', format: 'RICH_TEXT' })
    await system.collection('tables').insertOne({
      slug: 'posts',
      fields: [rich],
      description: '<p>Ola <strong>mundo</strong></p>',
    })
    await data
      .collection('posts')
      .insertMany([
        { corpo: '<h2>Titulo</h2><ul><li>um</li></ul>' },
        { corpo: '**ja markdown**' },
      ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '57-migrate-rich-text-html-to-markdown',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('posts')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(rows).toEqual([
      { corpo: '## Titulo\n\n-   um' },
      { corpo: '**ja markdown**' },
    ])
    expect(
      (await system.collection('tables').findOne({ slug: 'posts' }))
        ?.description,
    ).toBe('Ola **mundo**')
  })
})
