/**
 * The legacy HTML to markdown converter, and the test that tells whether a value is
 * legacy.
 *
 * It lives here, and not inside the migration, because the migration ends with
 * `await runMigration(...)` at the module top level: importing it to check the
 * converter would open a database connection. Here the piece is pure.
 */

import TurndownService from 'turndown'
import type { TurndownElement } from 'turndown'

/**
 * The block tag only legacy HTML has. It is the whole discriminant.
 *
 * Converting markdown by mistake would be destructive: `turndown` escapes `*`, `_`
 * and `#` in the text, so an already converted document would become `\*\*negrito\*\*`.
 * The editor's `getHTML()` always wraps the content in one of these tags, and the
 * markdown serializer never emits any -- it separates blocks with a blank
 * line and writes tables in GFM. The islands markdown carries are all
 * inline (`<img>`, `<a>`, `<span>`, `<mark>`, `<u>`) and do not match here.
 */
export const BLOCK_TAG = /<(?:p|h[1-6]|ul|ol|blockquote|pre|table|div)[\s>/]/i

/** The same reach, so Mongo drops it before fetching the document. */
export const BLOCK_TAG_FILTER = {
  $regex: '<(p|h[1-6]|ul|ol|blockquote|pre|table|div)[\\s>/]',
  $options: 'i',
}

/** An image markdown expresses on its own: only `src`, `alt` and `title`. */
const PLAIN_IMAGE_ATTRIBUTES: ReadonlySet<string> = new Set([
  'src',
  'alt',
  'title',
])

export class RichTextHtml {
  static isPlainImage(node: TurndownElement): boolean {
    for (const attribute of Array.from(node.attributes)) {
      if (!PLAIN_IMAGE_ATTRIBUTES.has(attribute.name.toLowerCase()))
        return false
    }
    return true
  }

  /** An anchor that only wraps an image; markdown does not express that. */
  static isImageAnchor(node: TurndownElement): boolean {
    if (node.nodeName !== 'A') return false
    const children = Array.from(node.childNodes).filter(
      (child) =>
        child.nodeType !== TEXT_NODE || (child.textContent ?? '').trim() !== '',
    )
    const [only] = children
    if (children.length !== 1 || !only) return false
    return only.nodeName === 'IMG'
  }

  static buildTurndown(): TurndownService {
    const turndown = new TurndownService({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      emDelimiter: '*',
    })

    // The islands the new format also keeps as HTML.
    turndown.keep(['u', 'mark'])

    turndown.addRule('mentionSpan', {
      filter: (node) =>
        node.nodeName === 'SPAN' && node.classList.contains('mention'),
      replacement: (_content, node) => node.outerHTML,
    })

    turndown.addRule('coloredSpan', {
      filter: (node) =>
        node.nodeName === 'SPAN' &&
        (node.getAttribute('style') ?? '').includes('color'),
      replacement: (_content, node) => node.outerHTML,
    })

    // A plain image becomes markdown; a formatted one stays HTML, which is the only way
    // for the border, the float and the dimension to survive.
    turndown.addRule('image', {
      filter: 'img',
      replacement: (_content, node) => {
        if (!RichTextHtml.isPlainImage(node)) return node.outerHTML
        const source = node.getAttribute('src') ?? ''
        const alt = node.getAttribute('alt') ?? ''
        const title = node.getAttribute('title')
        if (title) return `![${alt}](${source} "${title}")`
        return `![${alt}](${source})`
      },
    })

    // The line break is what makes the anchor count as an HTML block -- the same
    // reason as migration 56, and the same format the editor emits today.
    turndown.addRule('imageAnchor', {
      filter: (node) => RichTextHtml.isImageAnchor(node),
      replacement: (_content, node) => {
        const image = node.querySelector('img')
        if (!image) return node.outerHTML
        const open = node.outerHTML.slice(
          0,
          node.outerHTML.indexOf(image.outerHTML),
        )
        return `${open}\n${image.outerHTML}\n</a>`
      },
    })

    return turndown
  }

  /**
   * The converted value, or `null` when it is already markdown.
   *
   * The block test runs here too, and not only in the Mongo filter: the walker reads
   * `tables.description` in memory, and converting markdown by mistake cannot be
   * undone.
   */
  static htmlToMarkdown(
    turndown: TurndownService,
    value: string,
  ): string | null {
    if (!BLOCK_TAG.test(value)) return null
    const next = turndown.turndown(value).trim()
    if (next === value) return null
    return next
  }
}

/** `nodeType` of a text node, in the DOM. */
const TEXT_NODE = 3
