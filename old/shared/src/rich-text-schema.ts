// The commands each extension adds to the editor (`toggleBold`, `insertTable`,
// `setColor`...) are `@tiptap/core` augmentations: the references keep them in
// this file's declarations, so the editor that runs the list gets them too.
/// <reference types="@tiptap/starter-kit" preserve="true" />
/// <reference types="@tiptap/extension-code-block-lowlight" preserve="true" />
/// <reference types="@tiptap/extension-color" preserve="true" />
/// <reference types="@tiptap/extension-highlight" preserve="true" />
/// <reference types="@tiptap/extension-image" preserve="true" />
/// <reference types="@tiptap/extension-link" preserve="true" />
/// <reference types="@tiptap/extension-table" preserve="true" />
/// <reference types="@tiptap/extension-text-align" preserve="true" />
/// <reference types="@tiptap/extension-text-style" preserve="true" />
/// <reference types="@tiptap/extension-underline" preserve="true" />

/**
 * The rich-text schema: the one Tiptap extension list that the editor, the
 * static renderer and the legacy conversion (migration 89) share, so reading
 * never loses a node or mark that editing can produce, and the conversion
 * keeps exactly what the editor would
 * (_doc-lib/tiptap.md#api/utilities/html,
 * https://tiptap.dev/docs/editor/api/utilities/html).
 *
 * The only file of `shared/` that imports `@tiptap/*` and `lowlight`
 * (decision #59); `pattern:check` holds that.
 */

import { mergeAttributes } from '@tiptap/core'
import type { AnyExtension, Extensions, JSONContent } from '@tiptap/core'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import TiptapImage from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Mention from '@tiptap/extension-mention'
import type { MentionOptions } from '@tiptap/extension-mention'
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import Underline from '@tiptap/extension-underline'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import type { Root as HastRoot } from 'hast'
import { common, createLowlight } from 'lowlight'

import { RichText } from './records/rich-text.js'
import { isSafeHref } from './validator.js'

type NodeAttrs = Readonly<Record<string, unknown>>

// --- Image ---------------------------------------------------------------

export type ImageAlign = 'left' | 'center' | 'right'

/** The link `target`: either it opens in a new tab, or there is nothing to declare. */
export type ImageTarget = '_blank'

export type ImageAttributes = {
  readonly src: string
  readonly alt: string | null
  readonly title: string | null
  readonly width: number | null
  readonly height: number | null
  readonly border: number | null
  readonly hspace: number | null
  readonly vspace: number | null
  readonly align: ImageAlign | null
  readonly href: string | null
  readonly target: ImageTarget | null
  readonly id: string | null
  readonly class: string | null
}

/** The layout style of an image, in the camelCase a React `style` takes. */
export type ImageStyle = {
  border?: string
  float?: 'left' | 'right'
  display?: 'block'
  marginInline?: string
  marginBlock?: string
}

const IMAGE_ALIGN_VALUES = ['left', 'center', 'right'] as const

const ALIGN_STYLES = {
  left: { float: 'left' },
  right: { float: 'right' },
  center: { display: 'block', marginInline: 'auto' },
} as const satisfies Record<ImageAlign, ImageStyle>

/**
 * The `renderHTML` of an attribute that only exists for `buildStyle` and for
 * the outer `<a>`: it does not become an `<img>` attribute.
 */
const HIDDEN_ATTRIBUTE = {
  default: null,
  renderHTML: (): Record<string, string> => ({}),
} as const

/**
 * Image with the properties of the formatting dialog: size, border,
 * spacing, alignment, link and the advanced fields.
 *
 * The bare `@tiptap/extension-image` accepts `src`, `alt` and `title`. The rest
 * lives here, and the `buildStyle`/`parseStyle` pair is the only place that
 * knows the translation between attribute and CSS.
 *
 * Markdown serialization (the editor's Markdown mode) follows the same path as
 * the mention: an unformatted image stays `![alt](src)`, a formatted image
 * becomes raw `<img>` inside the Markdown, so formatting survives the
 * round-trip. An image **with a link** breaks the line inside the anchor:
 * `<a …><img …></a>` on one line is not an HTML block for CommonMark, the
 * parser treats it as inline HTML and drops the `image` node, which is a
 * block. With the `<a>` alone on its line the token becomes a block.
 */
export class RichTextImage {
  static isAlign(value: unknown): value is ImageAlign {
    if (typeof value !== 'string') return false
    return IMAGE_ALIGN_VALUES.some((align) => align === value)
  }

  /**
   * The image style, for the dialog preview and for the node's `renderHTML`.
   * Centered uses `margin-inline: auto`, so HSpace has nowhere to go; the
   * dialog disables the field in that case.
   */
  static buildStyleObject(attributes: Partial<ImageAttributes>): ImageStyle {
    const { border, hspace, vspace, align } = attributes
    const style: ImageStyle = {}

    if (border && border > 0) style.border = `${border}px solid currentColor`
    if (align) Object.assign(style, ALIGN_STYLES[align])
    if (align !== 'center' && hspace && hspace > 0) {
      style.marginInline = `${hspace}px`
    }
    if (vspace && vspace > 0) style.marginBlock = `${vspace}px`

    return style
  }

  /** The same style, as the `style="..."` that goes to HTML and Markdown. */
  static buildStyle(attributes: Partial<ImageAttributes>): string | null {
    const entries = Object.entries(RichTextImage.buildStyleObject(attributes))
    if (entries.length === 0) return null
    return entries
      .map(
        ([property, value]) =>
          `${RichTextImage.toKebabCase(property)}:${String(value)}`,
      )
      .join(';')
  }

  /**
   * The height as an inline style on the `<img>`, separate from the layout.
   * Tailwind's preflight puts `height: auto` on every `<img>`, and the
   * `height` attribute loses to any CSS rule. It goes on the `<img>` even with
   * a link, because on the `<a>` it does not reach the image inside.
   */
  static buildSizeStyle(attributes: Partial<ImageAttributes>): string | null {
    const { height } = attributes
    if (!height || height <= 0) return null
    return `height:${height}px`
  }

  static getAttributes(node: { attrs: NodeAttrs }): ImageAttributes {
    const { attrs } = node
    let align: ImageAlign | null = null
    if (RichTextImage.isAlign(attrs.align)) align = attrs.align

    return {
      src: RichTextImage.readString(attrs.src) ?? '',
      alt: RichTextImage.readString(attrs.alt),
      title: RichTextImage.readString(attrs.title),
      width: RichTextImage.readNumber(attrs.width),
      height: RichTextImage.readNumber(attrs.height),
      border: RichTextImage.readNumber(attrs.border),
      hspace: RichTextImage.readNumber(attrs.hspace),
      vspace: RichTextImage.readNumber(attrs.vspace),
      align,
      href: RichTextImage.readHref(attrs.href),
      target: RichTextImage.readTarget(attrs.target),
      id: RichTextImage.readString(attrs.id),
      class: RichTextImage.readString(attrs.class),
    }
  }

  /** An image Markdown can express without HTML: only `src`, `alt`, `title`. */
  static isPlain(attributes: ImageAttributes): boolean {
    const { width, height, border, hspace, vspace, align, href, id } =
      attributes
    const decorations = [width, height, border, hspace, vspace, align, href, id]
    if (decorations.some((value) => value !== null)) return false
    return attributes.class === null
  }

  static buildMarkdown(attributes: ImageAttributes): string {
    if (RichTextImage.isPlain(attributes)) {
      const alt = RichTextImage.escapeMarkdownText(attributes.alt ?? '')
      const source = RichTextImage.escapeMarkdownUrl(attributes.src)
      if (attributes.title === null) return `![${alt}](${source})`
      const title = attributes.title.replace(/"/g, '\\"')
      return `![${alt}](${source} "${title}")`
    }

    const style = RichTextImage.buildStyle(attributes)
    const size = RichTextImage.buildSizeStyle(attributes)
    const isLinked = attributes.href !== null

    let imageStyle = RichTextImage.joinStyles(style, size)
    if (isLinked) imageStyle = size

    const attribute = (name: string, value: string | number | null): string =>
      RichTextImage.attribute(name, value)
    const image =
      '<img' +
      attribute('src', attributes.src) +
      attribute('alt', attributes.alt) +
      attribute('title', attributes.title) +
      attribute('width', attributes.width) +
      attribute('height', attributes.height) +
      attribute('id', attributes.id) +
      attribute('class', attributes.class) +
      attribute('style', imageStyle) +
      '>'

    if (!isLinked) return image

    let rel: string | null = null
    if (attributes.target === '_blank') rel = 'noopener noreferrer'

    return (
      '<a' +
      attribute('href', attributes.href) +
      attribute('target', attributes.target) +
      attribute('rel', rel) +
      attribute('style', RichTextImage.anchorStyle(style)) +
      `>\n${image}\n</a>`
    )
  }

  static readonly extension = TiptapImage.extend({
    addAttributes() {
      return {
        ...(this.parent?.() ?? {}),
        width: {
          default: null,
          parseHTML: (element: HTMLElement): number | null =>
            RichTextImage.readNumber(element.getAttribute('width')),
        },
        height: {
          default: null,
          parseHTML: (element: HTMLElement): number | null =>
            RichTextImage.readNumber(element.getAttribute('height')),
        },
        id: {
          default: null,
          parseHTML: (element: HTMLElement): string | null =>
            RichTextImage.readString(element.getAttribute('id')),
        },
        // Read and kept in the document, never rendered: a free-text class is
        // live Tailwind in the app (`fixed inset-0 z-50` covers the screen).
        class: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): string | null =>
            RichTextImage.readString(element.getAttribute('class')),
        },
        border: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): number | null =>
            RichTextImage.parseStyle(element).border,
        },
        hspace: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): number | null =>
            RichTextImage.parseStyle(element).hspace,
        },
        vspace: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): number | null =>
            RichTextImage.parseStyle(element).vspace,
        },
        align: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): ImageAlign | null =>
            RichTextImage.parseStyle(element).align,
        },
        href: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): string | null => {
            const anchor = element.parentElement
            if (!anchor || anchor.tagName !== 'A') return null
            return RichTextImage.readString(anchor.getAttribute('href'))
          },
        },
        target: {
          ...HIDDEN_ATTRIBUTE,
          parseHTML: (element: HTMLElement): ImageTarget | null => {
            const anchor = element.parentElement
            if (!anchor || anchor.tagName !== 'A') return null
            return RichTextImage.readTarget(anchor.getAttribute('target'))
          },
        },
      }
    },

    renderHTML({ node, HTMLAttributes }) {
      const attributes = RichTextImage.getAttributes(node)
      const style = RichTextImage.buildStyle(attributes)
      const size = RichTextImage.buildSizeStyle(attributes)

      const image = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)
      delete image.style

      if (attributes.href === null) {
        const imageStyle = RichTextImage.joinStyles(style, size)
        if (imageStyle !== null) image.style = imageStyle
        return ['img', image]
      }

      if (size !== null) image.style = size

      const anchor: Record<string, string> = { href: attributes.href }
      if (attributes.target !== null) anchor.target = attributes.target
      if (attributes.target === '_blank') anchor.rel = 'noopener noreferrer'
      anchor.style = RichTextImage.anchorStyle(style)

      return ['a', anchor, ['img', image]]
    },

    /**
     * The built-in `renderMarkdown` always emits `![alt](src)` and loses all
     * formatting. `markdownTokenName` and `parseMarkdown` still come from the
     * parent, which is what reads `![alt](src)` back.
     */
    renderMarkdown(node) {
      return RichTextImage.buildMarkdown(
        RichTextImage.getAttributes({ attrs: node.attrs ?? {} }),
      )
    },
  })

  private static toKebabCase(property: string): string {
    return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
  }

  private static joinStyles(...styles: Array<string | null>): string | null {
    const present = styles.filter((style) => style !== null)
    if (present.length === 0) return null
    return present.join(';')
  }

  private static readPixels(
    style: CSSStyleDeclaration,
    property: string,
  ): number | null {
    const raw = style.getPropertyValue(property)
    const match = /^(\d+(?:\.\d+)?)px$/.exec(raw.trim())
    if (!match) return null
    const value = Number(match[1])
    if (!Number.isFinite(value) || value <= 0) return null
    return Math.round(value)
  }

  /**
   * The element that carries the style: the `<a>` when the image has a link,
   * the image itself when it does not. Out of flow, `float` and `margin` only
   * apply to the outermost element.
   */
  private static styleHost(element: HTMLElement): HTMLElement {
    const parent = element.parentElement
    if (parent && parent.tagName === 'A') return parent
    return element
  }

  /** The inverse reading of `buildStyle`, for the HTML coming back from Markdown. */
  private static parseStyle(
    element: HTMLElement,
  ): Pick<ImageAttributes, 'border' | 'hspace' | 'vspace' | 'align'> {
    const { style } = RichTextImage.styleHost(element)

    let align: ImageAlign | null = null
    const float = style.getPropertyValue('float').trim()
    if (float === 'left' || float === 'right') align = float
    if (style.getPropertyValue('display').trim() === 'block') align = 'center'

    let hspace: number | null = null
    if (align !== 'center') {
      hspace = RichTextImage.readPixels(style, 'margin-inline-start')
    }

    return {
      border: RichTextImage.readPixels(style, 'border-top-width'),
      hspace,
      vspace: RichTextImage.readPixels(style, 'margin-block-start'),
      align,
    }
  }

  private static readString(value: unknown): string | null {
    if (typeof value !== 'string') return null
    const trimmed = value.trim()
    if (trimmed.length === 0) return null
    return trimmed
  }

  private static readNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value !== 'string') return null
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return null
    return parsed
  }

  /**
   * The image link, rejected when the scheme is not fit for navigation. The
   * node `href` also comes from `parseHTML` of pasted HTML; `renderHTML` and
   * the Markdown serializer both read it here, so one filter closes both.
   */
  private static readHref(value: unknown): string | null {
    const href = RichTextImage.readString(value)
    if (href === null) return null
    if (!isSafeHref(href)) return null
    return href
  }

  private static readTarget(value: unknown): ImageTarget | null {
    if (value === '_blank') return '_blank'
    return null
  }

  private static attribute(
    name: string,
    value: string | number | null,
  ): string {
    if (value === null) return ''
    return ` ${name}="${RichText.escapeAttribute(String(value))}"`
  }

  private static escapeMarkdownText(value: string): string {
    return value.replace(/[\\[\]]/g, '\\$&')
  }

  private static escapeMarkdownUrl(value: string): string {
    return value.replace(/[()\s]/g, encodeURIComponent)
  }

  /**
   * `line-height:0` makes the link border hug the image instead of leaving
   * the text line space below it.
   */
  private static anchorStyle(style: string | null): string {
    let suffix = ''
    if (style !== null) suffix = `;${style}`
    return `line-height:0${suffix}`
  }
}

// --- Mention -------------------------------------------------------------

export type MentionAttrs = {
  readonly id: string
  readonly label: string
}

/**
 * The mention node without the suggestion popup: the schema part that the
 * editor, the `MarkdownManager` and the static renderer share. The editor
 * configures it again with a `suggestion`.
 */
export class MentionNode {
  static attrs(node: { attrs: NodeAttrs }): MentionAttrs {
    const id = node.attrs.id
    const label = node.attrs.label
    let safeId = ''
    if (typeof id === 'string') safeId = id
    let safeLabel = ''
    if (typeof label === 'string') safeLabel = label
    return { id: safeId, label: safeLabel }
  }

  /**
   * The mention as raw `<span>` inside Markdown (Markdown mode and legacy
   * values). `id` and `label` come from the mentioned account, whose name is
   * free text, so both are escaped before entering an attribute.
   */
  static toMarkdown({ id, label }: MentionAttrs): string {
    const attribute = RichText.escapeAttribute(label)
    const text = RichText.escapeAttribute(label.replace(/[\\\]]/g, '\\$&'))
    return `<span class="mention" data-id="${RichText.escapeAttribute(id)}" data-label="${attribute}">@${text}</span>`
  }

  /**
   * `span.mention` is how legacy Markdown stores the mention; the package's
   * own `parseHTML` only knows `span[data-type="mention"]`.
   */
  static readonly extension = Mention.extend({
    parseHTML() {
      return [{ tag: 'span.mention' }, ...(this.parent?.() ?? [])]
    },

    renderMarkdown(node) {
      return MentionNode.toMarkdown(
        MentionNode.attrs({ attrs: node.attrs ?? {} }),
      )
    },
  })

  /** Options shared by the read-only and the editor variants. */
  static readonly options: Partial<MentionOptions> = {
    HTMLAttributes: {
      class: 'mention',
      'data-testid': 'mention',
    },
    renderText: ({ node }): string => {
      const { label } = MentionNode.attrs(node)
      return '@' + label
    },
  }

  /** The read-only variant: no suggestion, no resolver. */
  static readOnly(): ReturnType<typeof Mention.configure> {
    return MentionNode.extension.configure(MentionNode.options)
  }
}

// --- Schema --------------------------------------------------------------

/** Hex, `rgb()`/`hsl()` or a name: the forms the color picker produces. */
const CSS_COLOR = String.raw`(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%/]+\)|[a-z]+)`
const SAFE_CSS_COLOR = new RegExp(`^${CSS_COLOR}$`, 'i')

/*
 * Marks whose default Markdown serializer is not GFM (`++x++`, `==x==`) or
 * does not exist (`textStyle`, which would silently drop the color). They
 * serialize to inline HTML, which `parseHTML` reads back. This only matters
 * for the Markdown/HTML modes of the editor: the stored value is JSON.
 */
const UnderlineHtml = Underline.extend({
  renderMarkdown: (node, helpers) => `<u>${helpers.renderChildren(node)}</u>`,
})

const HighlightHtml = Highlight.extend({
  renderMarkdown(node, helpers) {
    const inner = helpers.renderChildren(node)
    const color = RichTextSchema.safeCssColor(node.attrs?.color)
    if (color === null) return `<mark>${inner}</mark>`
    return `<mark data-color="${color}" style="background-color: ${color}; color: inherit">${inner}</mark>`
  },
})

/**
 * A link marked "open in a new tab" serializes as HTML: the default
 * `[text](href "title")` loses `target`/`rel`.
 */
const LinkHtml = Link.extend({
  renderMarkdown(node, helpers) {
    const inner = helpers.renderChildren(node)
    let href = ''
    if (typeof node.attrs?.href === 'string') href = node.attrs.href
    if (node.attrs?.target === '_blank') {
      return `<a href="${RichText.escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    }
    let title = ''
    if (typeof node.attrs?.title === 'string') title = node.attrs.title
    if (title) return `[${inner}](${href} "${title.replaceAll('"', '\\"')}")`
    return `[${inner}](${href})`
  },
})

const TextStyleHtml = TextStyle.extend({
  renderMarkdown(node, helpers) {
    const inner = helpers.renderChildren(node)
    const color = RichTextSchema.safeCssColor(node.attrs?.color)
    if (color === null) return inner
    return `<span style="color: ${color}">${inner}</span>`
  },
})

/**
 * What the reader takes from lowlight. Typed here, not inferred: lowlight's
 * own types pull `highlight.js`, whose declarations load the DOM lib into
 * every consumer, the backend included.
 */
export type CodeHighlighter = {
  highlight(language: string, value: string): HastRoot
  highlightAuto(value: string): HastRoot
  registered(language: string): boolean
}

/** The single lowlight instance, with the `common` language set. */
const LOWLIGHT = createLowlight(common)

export class RichTextSchema {
  static readonly lowlight: CodeHighlighter = LOWLIGHT

  private static markdown: MarkdownManager | null = null

  /**
   * The color that may enter a `style` attribute, or `null`. The mark color
   * comes from `parseHTML` (pasted or imported HTML); interpolated raw, a
   * `red" onmouseover="..."` would close the attribute.
   */
  static safeCssColor(color: unknown): string | null {
    if (typeof color !== 'string') return null
    const trimmed = color.trim()
    if (!SAFE_CSS_COLOR.test(trimmed)) return null
    return trimmed
  }

  /**
   * The link scheme guard in the shape Tiptap calls. `protocols` only adds
   * schemes to Tiptap's built-in list; `isAllowedUri` is what narrows it, and
   * autolink, paste, `setLink` and the mark's `renderHTML` all go through it.
   */
  static isAllowedLinkUri(
    url: string,
    ctx: { defaultValidate: (url: string) => boolean },
  ): boolean {
    return isSafeHref(url) && ctx.defaultValidate(url)
  }

  /**
   * The schema extensions. `mention` replaces the read-only mention node: the
   * editor passes the variant with the suggestion popup.
   */
  static extensions(
    mention: AnyExtension = MentionNode.readOnly(),
  ): Extensions {
    return [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // Replaced by `CodeBlockLowlight` below.
        codeBlock: false,
        // StarterKit 3 already ships `link` and `underline`; registering them
        // again duplicated the marks. Both come configured below.
        link: false,
        underline: false,
      }),
      CodeBlockLowlight.configure({ lowlight: LOWLIGHT }),
      TextStyleHtml,
      UnderlineHtml,
      Color,
      HighlightHtml.configure({ multicolor: true }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
        alignments: ['left', 'center', 'right', 'justify'],
      }),
      LinkHtml.configure({
        // No default `target`: only the "new tab" checkbox sets it.
        HTMLAttributes: { target: null },
        autolink: true,
        openOnClick: false,
        isAllowedUri: (url, ctx) => RichTextSchema.isAllowedLinkUri(url, ctx),
      }),
      RichTextImage.extension,
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      mention,
    ]
  }

  /**
   * Markdown (legacy value, AI answer, MCP text) to Tiptap JSON through the
   * schema (_doc-lib/tiptap.md#editor/markdown/api/markdown-manager,
   * https://tiptap.dev/docs/editor/markdown/api/markdown-manager). The raw
   * HTML islands (formatted image, mention, color) need a `window.DOMParser`:
   * without one `@tiptap/markdown` keeps them as literal text.
   */
  static fromMarkdown(markdown: string): JSONContent {
    if (RichTextSchema.markdown === null) {
      RichTextSchema.markdown = new MarkdownManager({
        extensions: RichTextSchema.extensions(),
      })
    }
    return RichTextSchema.markdown.parse(markdown)
  }

  /**
   * A stored value as the stored Tiptap document, or `null` when there is
   * nothing to convert (empty, or already a document). Legacy HTML goes the
   * same way: Markdown carries HTML blocks, and `parse` reads them with the
   * extensions' `parseHTML`.
   */
  static toDocument(value: string): string | null {
    if (value.trim().length === 0) return null
    if (RichText.isDocument(value)) return null
    return JSON.stringify(RichTextSchema.fromMarkdown(value))
  }
}
