/**
 * Migration: a linked image in rich text becomes an HTML block again.
 *
 * The editor wrote a linked image as `<a ...><img ...></a>` **on a single
 * line**. That is not an HTML block for CommonMark -- `<a>` does not open a block --,
 * so the markdown parser treats the anchor as a paragraph with inline HTML and
 * drops the `image` node, which is a block. In practice: opening and saving such
 * content **silently erased the image**.
 *
 * The fix in the editor
 * (`frontend/src/components/common/rich-editor/extensions/image.ts`) started
 * breaking the line inside the anchor, which turns the token into a block. This migration
 * applies the same break to what was already written, so the debt does not die on the
 * first save.
 *
 * The viewer renders both forms identically, so the change is
 * invisible to the reader.
 *
 * Runs **before** 57: there `turndown` converts a whole legacy HTML document,
 * and its linked-image rule already emits the form with the break. In this order
 * each value is touched only once.
 *
 * Idempotent by construction: after the first pass there is no longer an adjacent
 * `<a...><img...></a>` to match.
 *
 * Marker: MIGRATION_RICH_TEXT_LINKED_IMAGE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/56-migrate-rich-text-linked-image.ts
 *   Prod: node database/migrations/56-migrate-rich-text-linked-image.js
 */

import { RichTextWalker } from './_shared.rich-text-walker'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Texto rico: imagem com link volta a ser bloco HTML'

/** `<a ...><img ...></a>` glued together; what the markdown parser drops. */
const LINKED_IMAGE = /(<a\b[^>]*>)(<img\b[^>]*>)(<\/a>)/gi

/** The same reach as the regex above, so Mongo filters before fetching. */
const LINKED_IMAGE_FILTER = { $regex: '<a[^>]*><img', $options: 'i' }

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RICH_TEXT_LINKED_IMAGE_AT',
  withDataConnection: true,
  async run({ db, dataDb, dataDbOf, logger }): Promise<string> {
    const result = await RichTextWalker.walkRichText({
      db,
      dataDb,
      dataDbOf,
      logger,
      filter: LINKED_IMAGE_FILTER,
      transform: (value) => {
        const next = value.replace(
          LINKED_IMAGE,
          (_match, open: string, image: string, close: string) =>
            `${open}\n${image}\n${close}`,
        )
        if (next === value) return null
        return next
      },
    })

    return (
      `${result.rows} linha(s), ${result.fields} campo(s), ` +
      `${result.menus} menu(s) e ${result.tables} tabela(s) com imagem com link corrigida`
    )
  },
})
