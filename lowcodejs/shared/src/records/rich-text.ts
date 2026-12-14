/**
 * One node of a stored Tiptap document (`editor.getJSON()`). Only what the
 * text readers below need: the type, the text of a text node, the attributes
 * of a mention and the children.
 */
type RichTextNode = {
  readonly type: string
  readonly text?: string
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly marks?: ReadonlyArray<unknown>
  readonly content?: ReadonlyArray<RichTextNode>
}

/** Nodes whose children are inline: each one becomes a line of text. */
const TEXTBLOCK_TYPES: ReadonlySet<string> = new Set([
  'paragraph',
  'heading',
  'codeBlock',
])

/**
 * Plain text of a rich text value.
 *
 * The editor stores the Tiptap JSON document (`frontend.md` §8). Values
 * written before that are Markdown carrying raw HTML islands (formatted image,
 * mention) or, older still, HTML; both still live in the database until the
 * conversion migration runs. The readers here take any of the three.
 *
 * Consumers show the content outside the viewer: the exported CSV cell, the
 * notification excerpt and the "this message is empty" check. The MCP writes
 * plain text through `fromPlainText`, so what it stores is a document too.
 */
export class RichText {
  static toPlainText(
    value: string,
    options: { keepLines?: boolean } = {},
  ): string {
    const document = RichText.parseDocument(value)
    if (document === null) return RichText.stripMarkdown(value, options)

    const lines: Array<string> = []
    RichText.collectLines(document, lines)
    const joined = lines.join('\n')

    if (options.keepLines) return RichText.tidyLines(joined)
    return joined.replace(/\s+/g, ' ').trim()
  }

  /**
   * Notification excerpt: the plain text cut at `max`. With `ellipsis`, a
   * full cut gets `...` (the forum only adds it in the e-mail; the kanban also
   * adds it in-app).
   */
  static excerpt(
    value: string,
    max: number,
    options: { ellipsis?: boolean } = {},
  ): string {
    const cut = RichText.toPlainText(value).slice(0, max)
    if (options.ellipsis && cut.length >= max) return `${cut}...`
    return cut
  }

  /**
   * A stored document from plain text, one paragraph per line. It is what a
   * writer without an editor (the MCP) stores, so every reader gets the same
   * shape.
   */
  static fromPlainText(text: string): string {
    const content = text.split('\n').map((line) => {
      if (line.length === 0) return { type: 'paragraph' }
      return { type: 'paragraph', content: [{ type: 'text', text: line }] }
    })
    return JSON.stringify({ type: 'doc', content })
  }

  /**
   * Every destination the value links to: the `link` marks and the `href` of a
   * node (the linked image) in a document, the `href` attributes and the
   * `](target)` of the legacy HTML and Markdown. The writer checks them with
   * `isSafeHref` (`frontend.md` §8, "Link em conteúdo rico").
   */
  static hrefs(value: string): Array<string> {
    const document = RichText.parseDocument(value.trim())
    if (document !== null) return RichText.collectHrefs(document)

    const found: Array<string> = []
    for (const match of value.matchAll(/href\s*=\s*["']([^"']*)["']/gi)) {
      found.push(match[1] ?? '')
    }
    for (const match of value.matchAll(/\]\(([^)]*)\)/g)) {
      found.push((match[1] ?? '').trim())
    }
    return found
  }

  private static collectHrefs(node: RichTextNode): Array<string> {
    const found: Array<string> = []
    const own = node.attrs?.href
    if (typeof own === 'string') found.push(own)

    const marks: unknown = Reflect.get(node, 'marks')
    if (Array.isArray(marks)) {
      const list: ReadonlyArray<unknown> = marks
      for (const mark of list) {
        const href = RichText.markHref(mark)
        if (href !== null) found.push(href)
      }
    }

    for (const child of node.content ?? []) {
      found.push(...RichText.collectHrefs(child))
    }
    return found
  }

  private static markHref(mark: unknown): string | null {
    if (typeof mark !== 'object' || mark === null) return null
    if (!('attrs' in mark) || typeof mark.attrs !== 'object') return null
    if (mark.attrs === null || !('href' in mark.attrs)) return null
    if (typeof mark.attrs.href !== 'string') return null
    return mark.attrs.href
  }

  /** True when the stored string already is a Tiptap document (not legacy). */
  static isDocument(value: string): boolean {
    return RichText.parseDocument(value.trim()) !== null
  }

  /** Escapes `&`, `"`, `<` and `>` so the value fits in a double-quoted HTML attribute. */
  static escapeAttribute(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
  }

  /**
   * The stored string as a Tiptap document, or `null` when it is not one
   * (legacy Markdown or HTML). The value comes from the database, so this is
   * the boundary where its shape is checked.
   */
  private static parseDocument(value: string): RichTextNode | null {
    if (!value.startsWith('{')) return null

    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch {
      return null
    }

    if (!RichText.isNode(parsed) || parsed.type !== 'doc') return null
    return parsed
  }

  private static isNode(value: unknown): value is RichTextNode {
    if (typeof value !== 'object' || value === null) return false
    if (!('type' in value) || typeof value.type !== 'string') return false
    if (!('content' in value) || value.content === undefined) return true
    return (
      Array.isArray(value.content) &&
      value.content.every((child) => RichText.isNode(child))
    )
  }

  private static collectLines(node: RichTextNode, lines: Array<string>): void {
    if (TEXTBLOCK_TYPES.has(node.type)) {
      lines.push(...RichText.inlineText(node).split('\n'))
      return
    }

    for (const child of node.content ?? []) RichText.collectLines(child, lines)
  }

  /** The name of whoever was mentioned; Tiptap writes text, the rest becomes empty. */
  private static mentionLabel(node: RichTextNode): string {
    const label = node.attrs?.label
    if (typeof label === 'string') return label
    return ''
  }

  private static inlineText(node: RichTextNode): string {
    return (node.content ?? [])
      .map((child) => {
        if (child.type === 'text') return child.text ?? ''
        if (child.type === 'hardBreak') return '\n'
        if (child.type === 'mention') return `@${RichText.mentionLabel(child)}`
        return RichText.inlineText(child)
      })
      .join('')
  }

  /** One line per block, inner spaces collapsed, at most one blank line. */
  private static tidyLines(text: string): string {
    return text
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }

  /**
   * Legacy values. Order matters: HTML goes first because `<a href="x">y</a>`
   * has no bracket for the Markdown pass, and the image goes before the link
   * because `![alt](src)` also matches the link pattern and would leave the
   * `!` behind.
   */
  private static stripMarkdown(
    value: string,
    options: { keepLines?: boolean },
  ): string {
    const withoutBreaks = value
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    const withoutTags = RichText.stripTags(withoutBreaks, ' ').replace(
      /&nbsp;/g,
      ' ',
    )
    const withoutImages = RichText.replaceLinks(withoutTags, '![', false)
    const stripped = RichText.replaceLinks(withoutImages, '[', true).replace(
      /[`*_~#>]/g,
      '',
    )

    // The CSV quotes the cell and the spreadsheet keeps the line breaks: a
    // multi-line text used to become one line in the export.
    if (options.keepLines) return RichText.tidyLines(stripped)

    return stripped.replace(/\s+/g, ' ').trim()
  }

  /**
   * Same result as `value.replace(/<[^>]*>/g, replacement)` in linear time.
   * The regex restarts its scan at every `<`, O(n²) on a run of `<` with no
   * `>` (a 1 MB forum message froze the event loop). A tag runs from a `<` to
   * the first `>` after it; once no `>` is left, no later `<` can close.
   */
  static stripTags(value: string, replacement: string): string {
    let output = ''
    let copied = 0
    let index = value.indexOf('<')
    while (index !== -1) {
      const close = value.indexOf('>', index + 1)
      if (close === -1) break
      output += value.slice(copied, index) + replacement
      copied = close + 1
      index = value.indexOf('<', copied)
    }
    return output + value.slice(copied)
  }

  /**
   * Same result as `/!\[[^\]]*\]\([^)]*\)/g` (`opener` `![`, text dropped) or
   * `/\[([^\]]*)\]\([^)]*\)/g` with `$1` (`opener` `[`, text kept), in linear
   * time. A link is the opener, text up to the first `]`, then `(` right after
   * it and a target up to the first `)`. Each next `]` and `)` is looked up
   * once and reused while it is still ahead, where the regex rescanned to the
   * end of the string from every opener.
   */
  private static replaceLinks(
    value: string,
    opener: string,
    keepText: boolean,
  ): string {
    let output = ''
    let copied = 0
    let nextBracket = -1
    let nextParen = -1
    let index = value.indexOf(opener)
    while (index !== -1) {
      const textStart = index + opener.length
      if (nextBracket !== Infinity && nextBracket < textStart) {
        nextBracket = value.indexOf(']', textStart)
        if (nextBracket === -1) nextBracket = Infinity
      }
      if (nextBracket === Infinity) break

      let close = -1
      if (value[nextBracket + 1] === '(') {
        if (nextParen !== Infinity && nextParen < nextBracket + 2) {
          nextParen = value.indexOf(')', nextBracket + 2)
          if (nextParen === -1) nextParen = Infinity
        }
        if (nextParen !== Infinity) close = nextParen
      }

      if (close === -1) {
        index = value.indexOf(opener, index + 1)
        continue
      }

      output += value.slice(copied, index)
      if (keepText) output += value.slice(textStart, nextBracket)
      copied = close + 1
      index = value.indexOf(opener, copied)
    }
    return output + value.slice(copied)
  }
}
