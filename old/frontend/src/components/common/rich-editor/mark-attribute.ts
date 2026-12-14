import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'

/**
 * A text attribute of the mark in the selection. Tiptap's `getAttributes()`
 * returns `Record<string, any>`; whatever is not text arrives as `undefined`.
 */
export function markAttribute(
  editor: Editor,
  mark: string,
  attribute: string,
): string | undefined {
  const value: unknown = editor.getAttributes(mark)[attribute]
  if (typeof value === 'string') return value
  return undefined
}

/**
 * `markAttribute` for render: read through `useEditorState`. Read straight in
 * render, with the stable editor, the React Compiler kept the first answer: the
 * link popover reopened empty and the color pickers showed a stale color
 * (RTE-03; _doc-lib/tiptap.md#guides/performance).
 */
export function useMarkAttribute(
  editor: Editor,
  mark: string,
  attribute: string,
): string | undefined {
  return useEditorState({
    editor,
    selector: ({ editor: current }) => markAttribute(current, mark, attribute),
  })
}
