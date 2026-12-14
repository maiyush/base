/**
 * Migration: legacy rich text content, from HTML to markdown.
 *
 * The editor wrote **HTML** until the switch to markdown. After it the field
 * format became markdown with islands of raw HTML -- formatted image, linked
 * image, mention, color, highlight and underline --, and both formats started
 * living together in the database. This migration makes what was left behind uniform.
 *
 * **What it does not fix**, and it is worth saying so nobody expects from it what it
 * does not do: the viewer already renders legacy HTML (`rehypeRaw`), the editor already
 * converts it on the first save and the backend's `stripMarkdown` reads both. The gain
 * here is uniform storage, not behavior.
 *
 * ## How it tells one from the other
 *
 * Converting markdown by mistake would be destructive: `turndown` escapes `*`, `_`
 * and `#` in the text, so an already converted document would become `\*\*negrito\*\*`.
 * The discriminant is the **block tag**: the editor's `getHTML()` always wraps
 * the content in `<p>`, `<h1>`-`<h6>`, `<ul>`, `<ol>`, `<blockquote>`, `<pre>`,
 * `<table>` or `<div>`, and the markdown serializer never emits any of them
 * -- it separates blocks with a blank line and writes tables in GFM. The islands
 * markdown carries are all inline (`<img>`, `<a>`, `<span>`, `<mark>`,
 * `<u>`), and none matches the filter.
 *
 * ## What survives as HTML
 *
 * The same islands as the new format, for the same reasons -- markdown expresses
 * none of them and the frontend's `VIEWER_SANITIZE_SCHEMA` allows them:
 * formatted image, linked image (with the line break that makes it count as a
 * block), mention, color, highlight and underline.
 *
 * Idempotent: after the conversion the value no longer has a block tag, so the
 * second pass does not reach it.
 *
 * Marker: MIGRATION_RICH_TEXT_HTML_TO_MARKDOWN_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/57-migrate-rich-text-html-to-markdown.ts
 *   Prod: node database/migrations/57-migrate-rich-text-html-to-markdown.js
 */

import { BLOCK_TAG_FILTER, RichTextHtml } from './_shared.rich-text-html'
import { RichTextWalker } from './_shared.rich-text-walker'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Texto rico: conteudo legado de HTML para markdown'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RICH_TEXT_HTML_TO_MARKDOWN_AT',
  withDataConnection: true,
  async run({ db, dataDb, dataDbOf, logger }): Promise<string> {
    const turndown = RichTextHtml.buildTurndown()

    const result = await RichTextWalker.walkRichText({
      db,
      dataDb,
      dataDbOf,
      logger,
      filter: BLOCK_TAG_FILTER,
      transform: (value) => RichTextHtml.htmlToMarkdown(turndown, value),
    })

    return (
      `${result.rows} linha(s), ${result.fields} campo(s), ` +
      `${result.menus} menu(s) e ${result.tables} tabela(s) convertidas para markdown`
    )
  },
})
