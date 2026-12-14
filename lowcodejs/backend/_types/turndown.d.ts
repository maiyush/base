/**
 * `turndown` without dragging the DOM `lib` into the whole backend.
 *
 * The published `@types/turndown` types each callback with `HTMLElement`, which
 * requires `"lib": ["DOM"]` in `tsconfig` — and this is a Node process, where
 * `document` and `window` do not exist and should not start compiling. What
 * implements the DOM here is `@mixmark-io/domino`, embedded in
 * `turndown` itself, and what the rules use from it is the handful of members below.
 *
 * Used only by migration `57-migrate-rich-text-html-to-markdown`.
 */
declare module 'turndown' {
  /** The minimum of the element the rules of this repository touch. */
  export type TurndownElement = {
    nodeName: string
    nodeType: number
    textContent: string | null
    outerHTML: string
    attributes: ArrayLike<{ name: string; value: string }>
    childNodes: ArrayLike<TurndownElement>
    classList: { contains: (token: string) => boolean }
    getAttribute: (name: string) => string | null
    querySelector: (selector: string) => TurndownElement | null
  }

  export type TurndownOptions = {
    headingStyle?: 'setext' | 'atx'
    hr?: string
    br?: string
    bulletListMarker?: '-' | '+' | '*'
    codeBlockStyle?: 'indented' | 'fenced'
    emDelimiter?: '_' | '*'
    fence?: '```' | '~~~'
    strongDelimiter?: '__' | '**'
    linkStyle?: 'inlined' | 'referenced'
  }

  export type TurndownFilter =
    | string
    | string[]
    | ((node: TurndownElement, options: TurndownOptions) => boolean)

  export type TurndownReplacement = (
    content: string,
    node: TurndownElement,
    options: TurndownOptions,
  ) => string

  export default class TurndownService {
    constructor(options?: TurndownOptions)
    addRule(
      key: string,
      rule: { filter: TurndownFilter; replacement?: TurndownReplacement },
    ): this
    keep(filter: TurndownFilter): this
    remove(filter: TurndownFilter): this
    escape(value: string): string
    turndown(html: string): string
  }
}
