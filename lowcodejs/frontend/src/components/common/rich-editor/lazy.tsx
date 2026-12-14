import { lazy } from 'react'

import { Skeleton } from '#/components/ui/skeleton'

/**
 * The Tiptap editor and the viewer, loaded on demand, plus the skeleton that
 * takes their place while the bundle arrives.
 *
 * The three lived copied in the table config editor field and in the row rich
 * text field, and the skeleton must match the real editor, so two copies were
 * two chances for it to stop matching.
 */
// Each one points to the **module**, not to the barrel. Through the barrel both
// landed in the same chunk, so a cell that only displays text downloaded all
// of Tiptap along with the rich text reader.
export const Editor = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.Editor }
})

// The `Editor` parts come from the same module, and land in the chunk it already downloaded.
export const EditorModeTabs = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.EditorModeTabs }
})

export const EditorToolbar = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.EditorToolbar }
})

export const EditorBody = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.EditorBody }
})

export const EditorBubble = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.EditorBubble }
})

export const EditorCharCount = lazy(async () => {
  const m = await import('#/components/common/rich-editor/editor')
  return { default: m.EditorCharCount }
})

export const RichText = lazy(async () => {
  const m = await import('#/components/common/rich-text/rich-text')
  return { default: m.RichText }
})

export function EditorSkeleton(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 border rounded-md p-4">
      <div className="flex gap-2 flex-wrap border-b pb-2">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton
            key={i}
            className="size-6"
          />
        ))}
      </div>
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
