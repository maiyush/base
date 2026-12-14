import { ClientOnly } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import type { Extensions, JSONContent } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { renderToReactElement } from '@tiptap/static-renderer/pm/react'
import React from 'react'

import { Env } from '#/env'
import { cn } from '#/lib/cn'
import { IMAGE_LOADING } from '#/lib/image-loading'
import { m } from '#/paraglide/messages.js'
import { RichTextSchema, isSafeHref } from '@lowcodejs/shared'

import { RichTextContent } from './rich-text-content'

import './rich-text.css'

type HastRoot = ReturnType<typeof RichTextSchema.lowlight.highlight>
type HastChild = HastRoot['children'][number]

type RenderProps = {
  readonly node: ProseMirrorNode
  readonly children?: React.ReactNode
}

/**
 * How images load. `load` is the stored rich text, which the user wrote.
 * `same-origin` is text nobody on this installation wrote (the assistant's
 * reply): an image from another host would load with no click and carry in
 * its URL whatever the model read, so it becomes a plain link.
 */
export type RichTextImages = 'load' | 'same-origin'

/**
 * Turns the hast tree that lowlight produces into React elements, so the
 * highlighted code never goes through `innerHTML` (no rehype on the way).
 */
class HastToReact {
  static children(nodes: ReadonlyArray<HastChild>): Array<React.ReactNode> {
    return nodes.map((node, index) => HastToReact.node(node, index))
  }

  private static node(node: HastChild, key: number): React.ReactNode {
    if (node.type === 'text') return node.value
    if (node.type !== 'element') return null
    let className: string | undefined
    const raw = node.properties.className
    if (Array.isArray(raw)) className = raw.join(' ')
    return React.createElement(
      node.tagName,
      { key, className },
      HastToReact.children(node.children),
    )
  }
}

/**
 * Reads rich text through the Tiptap static renderer: Tiptap JSON goes to
 * `renderToReactElement` (_doc-lib/tiptap.md#api/utilities/static-renderer,
 * https://tiptap.dev/docs/editor/api/utilities/static-renderer), Markdown from
 * outside goes through `MarkdownManager.parse` first
 * (https://tiptap.dev/docs/editor/markdown/api/markdown-manager). The schema
 * of the shared extension list is the allowlist: HTML that no extension
 * parses never becomes a node, and the output is React elements, never
 * `innerHTML`.
 */
export class RichTextRenderer {
  private static schema: Extensions | null = null

  static extensions(): Extensions {
    if (RichTextRenderer.schema === null) {
      RichTextRenderer.schema = RichTextSchema.extensions()
    }
    return RichTextRenderer.schema
  }

  static render(
    doc: JSONContent,
    images: RichTextImages = 'load',
  ): React.ReactNode {
    const nodeMapping: Record<string, (props: RenderProps) => React.ReactNode> =
      { codeBlock: (props) => RichTextRenderer.codeBlock(props) }
    if (images === 'same-origin') {
      nodeMapping.image = (props): React.ReactNode =>
        RichTextRenderer.sameOriginImage(props)
    }
    try {
      return renderToReactElement({
        extensions: RichTextRenderer.extensions(),
        content: doc,
        options: {
          nodeMapping,
          // A node or mark the schema no longer knows keeps its text.
          unhandledNode: (props) => RichTextRenderer.passThrough(props),
          unhandledMark: (props) => RichTextRenderer.passThrough(props),
        },
      })
    } catch {
      return <PlainText content={JSON.stringify(doc)} />
    }
  }

  private static passThrough({
    children,
  }: {
    readonly children?: React.ReactNode
  }): React.ReactNode {
    return <>{children}</>
  }

  /**
   * The image only when it comes from this app or its API; any other host
   * becomes a link that loads nothing until the user clicks it.
   */
  private static sameOriginImage({ node }: RenderProps): React.ReactNode {
    const src = String(node.attrs.src ?? '')
    const alt = String(node.attrs.alt ?? '')
    if (RichTextRenderer.isOwnOrigin(src)) {
      return (
        // Inline content of unknown size: no fixed box to reserve, only the
        // lazy load (frontend.md §9.6).
        <img
          src={src}
          alt={alt}
          {...IMAGE_LOADING.fold}
        />
      )
    }
    let label = src
    if (alt) label = alt
    if (!isSafeHref(src)) return <span>{label}</span>
    return (
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer nofollow"
      >
        {label}
      </a>
    )
  }

  /** On the server there is no page origin to compare: nothing loads. */
  private static isOwnOrigin = createIsomorphicFn()
    .client((src: string): boolean => {
      if (!src) return false
      try {
        const { origin } = new URL(src, window.location.origin)
        return (
          origin === window.location.origin ||
          origin === new URL(Env.API_URL).origin
        )
      } catch {
        return false
      }
    })
    .server((): boolean => false)

  private static codeBlock({ node }: RenderProps): React.ReactNode {
    const language = String(node.attrs.language ?? '')
    const text = node.textContent
    let tree: HastRoot
    if (language && RichTextSchema.lowlight.registered(language)) {
      tree = RichTextSchema.lowlight.highlight(language, text)
    } else {
      tree = RichTextSchema.lowlight.highlightAuto(text)
    }
    let className = 'hljs'
    if (language) className = `hljs language-${language}`
    return (
      <pre>
        <code className={className}>{HastToReact.children(tree.children)}</code>
      </pre>
    )
  }
}

function PlainText({
  content,
}: {
  readonly content: string
}): React.JSX.Element {
  return (
    <p className="whitespace-pre-wrap">
      {RichTextContent.toPlainText(content)}
    </p>
  )
}

function MarkdownBody({
  markdown,
  images,
}: {
  readonly markdown: string
  readonly images: RichTextImages
}): React.ReactNode {
  // Client only (`ClientOnly` below): under SSR `@tiptap/markdown` has no
  // `DOMParser` and turns embedded HTML into literal text (frontend.md §8).
  return RichTextRenderer.render(RichTextSchema.fromMarkdown(markdown), images)
}

function DocBody({
  doc,
  images,
}: {
  readonly doc: JSONContent
  readonly images: RichTextImages
}): React.ReactNode {
  return RichTextRenderer.render(doc, images)
}

type RichTextProps = {
  readonly content: string
  readonly className?: string
  readonly images?: RichTextImages
}

/** Read-only rich text: the editor's JSON or Markdown from outside. */
export function RichText({
  content,
  className,
  images = 'load',
}: RichTextProps): React.JSX.Element {
  const parsed = RichTextContent.parse(content)

  let body: React.ReactNode = (
    <p className="text-muted-foreground">{m.editor_rich_text_no_content()}</p>
  )
  if (parsed.kind === 'doc' && !RichTextContent.isEmpty(content)) {
    body = (
      <DocBody
        doc={parsed.doc}
        images={images}
      />
    )
  }
  if (parsed.kind === 'markdown') {
    body = (
      <ClientOnly fallback={<PlainText content={parsed.markdown} />}>
        <MarkdownBody
          markdown={parsed.markdown}
          images={images}
        />
      </ClientOnly>
    )
  }

  return (
    <div
      data-slot="rich-text"
      data-testid="rich-editor-viewer"
      className={cn('prose prose-sm max-w-none dark:prose-invert', className)}
    >
      {body}
    </div>
  )
}
