import type * as React from 'react'

import { useIsMobile } from '#/hooks/use-mobile'

import { ChatPanel } from './chat-panel'

/**
 * The desktop side panel. **It is not a Sheet**: it is layout, a `div` that animates
 * the width, and the `open` here is the persisted boolean (`useChatSidebar`), not the
 * open state of a primitive.
 *
 * The mobile variant lives in `ChatTrigger`, where the visible button is the
 * `SheetTrigger` and the Sheet is uncontrolled. While the two shared a single
 * `open`, the Sheet was forced to be controlled.
 */
type ChatSidebarProps = {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

export function ChatSidebar({
  open,
  onOpenChange,
}: ChatSidebarProps): React.JSX.Element | null {
  const isMobile = useIsMobile()

  if (isMobile) return null

  return (
    <div
      data-slot="chat-sidebar"
      data-testid="chat-sidebar"
      data-open={open || undefined}
      // Closed, the panel stays in the DOM with width 0: `inert` takes it out of the Tab order.
      inert={!open}
      className="w-0 shrink-0 overflow-hidden transition-[width] duration-200 ease-linear data-open:w-85 data-open:border-l"
    >
      <div className="w-85 h-full">
        <ChatPanel onClose={() => onOpenChange(false)} />
      </div>
    </div>
  )
}
