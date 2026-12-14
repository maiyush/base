import { flip, offset, shift, size, useFloating } from '@floating-ui/react-dom'
import type { Editor as TiptapEditor } from '@tiptap/core'
import type Mention from '@tiptap/extension-mention'
import type { SuggestionOptions, SuggestionProps } from '@tiptap/suggestion'
import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'

import { MentionNode } from '@lowcodejs/shared'

import { MentionList } from '../bubble/mention-list'
import type {
  MentionItem,
  MentionListHandle,
  MentionPage,
  ResolveMentionPage,
} from '../bubble/mention-list'

export type { MentionPage, ResolveMentionPage }

export type MentionConfig = {
  readonly enabled: boolean
  readonly resolvePage: ResolveMentionPage
}

type ClientRectFn = () => DOMRect | null

type PopupState = {
  readonly items: Array<MentionItem>
  readonly query: string
  readonly hasMore: boolean
  readonly resolvePage: ResolveMentionPage
  readonly command: (item: MentionItem) => void
  readonly clientRect: ClientRectFn
  readonly ref: React.RefObject<MentionListHandle | null>
}

type PopupController = {
  readonly rerender: (state: PopupState | null) => void
  readonly destroy: () => void
}

/** Kept for callers and tests that build the stored Markdown form. */
export const buildMentionMarkdown = (
  attrs: Parameters<typeof MentionNode.toMarkdown>[0],
): string => MentionNode.toMarkdown(attrs)

type MentionFloatingPopupProps = {
  readonly state: PopupState | null
}

function MentionFloatingPopup({
  state,
}: MentionFloatingPopupProps): React.JSX.Element {
  const { refs, floatingStyles } = useFloating({
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableHeight, elements }): void {
          elements.floating.style.maxHeight = `${String(Math.min(288, availableHeight))}px`
        },
      }),
    ],
  })

  let clientRect: ClientRectFn | null = null
  if (state) clientRect = state.clientRect

  useEffect((): void => {
    if (!clientRect) return
    refs.setReference({
      getBoundingClientRect: (): DOMRect => {
        const rect = clientRect()
        if (!rect) return new DOMRect(0, 0, 0, 0)
        return rect
      },
    })
  }, [clientRect, refs])

  if (!state) return <></>
  const { ref: listRef } = state
  const { setFloating } = refs

  return (
    <div
      ref={setFloating}
      style={{
        ...floatingStyles,
        zIndex: 50,
        pointerEvents: 'auto',
        overflowY: 'auto',
      }}
    >
      <MentionList
        ref={listRef}
        items={state.items}
        query={state.query}
        hasMore={state.hasMore}
        resolvePage={state.resolvePage}
        command={state.command}
      />
    </div>
  )
}

function createPopup(): PopupController {
  const rootEl = document.createElement('div')
  rootEl.dataset.slot = 'mention-popup-root'
  rootEl.style.position = 'fixed'
  rootEl.style.top = '0'
  rootEl.style.left = '0'
  rootEl.style.zIndex = '9999'
  rootEl.style.pointerEvents = 'none'
  document.body.appendChild(rootEl)

  const reactRoot: Root = createRoot(rootEl)

  const rerender = (state: PopupState | null): void => {
    reactRoot.render(<MentionFloatingPopup state={state} />)
  }

  const destroy = (): void => {
    reactRoot.unmount()
    rootEl.remove()
  }

  return { rerender, destroy }
}

function isClientRectFn(value: unknown): value is ClientRectFn {
  return typeof value === 'function'
}

function pickClientRect(value: unknown): ClientRectFn | null {
  if (isClientRectFn(value)) return value
  return null
}

const NO_MENTIONS: ResolveMentionPage = () =>
  Promise.resolve({ items: [], hasMore: false })

/**
 * The mention resolver of each editor. The extension is created once with the
 * editor, and whoever searches (the page, the workspace) changes later: `Editor`
 * writes the current resolver here in an effect, and the extension reads it
 * through the editor that called it. Syncing with the editor (a system outside
 * React) is the effect's job, and no ref is read in render
 * (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
 */
export class MentionResolvers {
  private static readonly byEditor = new WeakMap<
    TiptapEditor,
    ResolveMentionPage
  >()

  static set(editor: TiptapEditor, resolvePage: ResolveMentionPage): void {
    MentionResolvers.byEditor.set(editor, resolvePage)
  }

  static of(editor: TiptapEditor): ResolveMentionPage {
    return MentionResolvers.byEditor.get(editor) ?? NO_MENTIONS
  }
}

export function buildMentionExtension(): ReturnType<typeof Mention.configure> {
  let currentHasMore = false

  const suggestion: Partial<SuggestionOptions<MentionItem>> = {
    char: '@',
    items: async ({ query, editor }): Promise<Array<MentionItem>> => {
      const result = await MentionResolvers.of(editor)(query, 1)
      currentHasMore = result.hasMore
      return result.items
    },
    render: () => {
      let popup: PopupController | null = null
      let resolvePage: ResolveMentionPage = NO_MENTIONS
      const ref = React.createRef<MentionListHandle | null>()
      let currentItems: Array<MentionItem> = []
      let currentQuery = ''
      let currentClientRect: ClientRectFn | null = null
      const noopCommand = (): void => {}
      let currentCommand: (item: MentionItem) => void = noopCommand

      const rerender = (): void => {
        if (!popup) return
        if (!currentClientRect) return
        popup.rerender({
          items: currentItems,
          query: currentQuery,
          hasMore: currentHasMore,
          resolvePage,
          command: currentCommand,
          clientRect: currentClientRect,
          ref,
        })
      }

      // What the suggestion sends on every open and every keystroke.
      const track = (props: SuggestionProps<MentionItem>): void => {
        resolvePage = MentionResolvers.of(props.editor)
        currentItems = props.items
        currentQuery = props.query
        currentCommand = (item: MentionItem): void => {
          props.command(item)
        }
        currentClientRect = pickClientRect(props.clientRect)
      }

      return {
        onStart: (props): void => {
          track(props)
          popup = createPopup()
          rerender()
        },
        onUpdate: (props): void => {
          track(props)
          rerender()
        },
        onKeyDown: (props): boolean => {
          if (props.event.key === 'Escape') {
            popup?.destroy()
            popup = null
            return true
          }
          return ref.current?.onKeyDown(props.event) ?? false
        },
        onExit: (): void => {
          popup?.destroy()
          popup = null
        },
      }
    },
  }

  return MentionNode.extension.configure({
    ...MentionNode.options,
    suggestion,
  })
}

export function extractMentionIds(editor: TiptapEditor | null): Array<string> {
  if (!editor) return []
  const ids = new Set<string>()
  editor.state.doc.descendants((node): boolean => {
    if (node.type.name === 'mention') {
      const { id } = MentionNode.attrs(node)
      if (id.length > 0) ids.add(id)
    }
    return true
  })
  return Array.from(ids)
}
