import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

const DOC = JSON.stringify({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'pronto' }] }],
})

/** The parsed document, or `null` when the value is not JSON. */
function parse(value: unknown): unknown {
  if (typeof value !== 'string') return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/**
 * Legacy rich text was Markdown with HTML islands (and older HTML). 89 writes
 * the Tiptap JSON document in the four carriers, through both data drivers,
 * and a second run changes nothing (6.54).
 */
describe('migration 89: legacy rich text to Tiptap JSON', () => {
  it('converts rows, field, table description and menu, and is idempotent', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const { table } = await seedTable({
      owner: new ObjectId().toHexString(),
      description: '**Tabela** de produtos',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Conteudo',
          slug: 'conteudo',
          type: FIELD_TYPE.TEXT_LONG,
          format: FIELD_FORMAT.RICH_TEXT,
        }),
      ],
    })
    await system
      .collection('fields')
      .updateOne({ slug: 'nome' }, { $set: { htmlContent: '<p>Ajuda</p>' } })
    const menu = new ObjectId()
    await system
      .collection('menus')
      .insertOne({ _id: menu, name: 'Pagina', html: '# Bem-vindo' })

    const products = await rowCollection(table)
    const ids = new Map<string, string>()
    const seeded = {
      markdown:
        'Oi <span class="mention" data-id="u1" data-label="Ana">@Ana</span> **forte**',
      html: '<h2>Titulo</h2><p>texto</p>',
      json: DOC,
      empty: '',
    }
    for (const [name, conteudo] of Object.entries(seeded)) {
      const { insertedId } = await products.insertOne({ nome: name, conteudo })
      ids.set(name, insertedId)
    }

    const first = await MigrationScriptHelper.runMigrationScript(
      '89-migrate-rich-text-to-tiptap-json',
      ['--force'],
    )
    expect(first.code).toBe(0)

    const conteudo = async (name: string): Promise<unknown> => {
      const row = await products.findOne({ _id: ids.get(name) ?? null })
      return row?.['conteudo']
    }

    const markdown = JSON.stringify(parse(await conteudo('markdown')))
    expect(markdown).toContain('"type":"mention"')
    expect(markdown).toContain('"id":"u1"')
    expect(markdown).toContain('"type":"bold"')
    expect(parse(await conteudo('html'))).toMatchObject({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 } },
        { type: 'paragraph' },
      ],
    })
    expect(await conteudo('json')).toBe(DOC)
    expect(await conteudo('empty')).toBe('')

    const field = await system
      .collection('fields')
      .findOne({ slug: 'nome' }, { sort: { _id: -1 } })
    expect(parse(field?.htmlContent)).toMatchObject({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    })
    const stored = await system
      .collection('tables')
      .findOne({ _id: new ObjectId(String(table._id)) })
    expect(parse(stored?.description)).toMatchObject({ type: 'doc' })
    const page = await system.collection('menus').findOne({ _id: menu })
    expect(parse(page?.html)).toMatchObject({
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 1 } }],
    })

    const before = await conteudo('markdown')
    const second = await MigrationScriptHelper.runMigrationScript(
      '89-migrate-rich-text-to-tiptap-json',
      ['--force'],
    )
    expect(second.code).toBe(0)
    expect(second.stdout).toContain(
      '0 row(s), 0 campo(s), 0 tabela(s), 0 menu(s)',
    )
    expect(await conteudo('markdown')).toBe(before)
  })
})
