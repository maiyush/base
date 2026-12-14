import { ChatCircleIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { useIsMobile } from '#/hooks/use-mobile'
import { m } from '#/paraglide/messages.js'

import { ChatPanel } from './chat-panel'

type ChatTriggerProps = {
  /** Desktop only: toggles the side panel, which is layout and not a Sheet. */
  readonly onClick: () => void
  readonly isOpen: boolean
}

/**
 * On mobile the trigger **is** the Sheet: the visible button is the `SheetTrigger`, and the
 * panel is uncontrolled; it opens and closes through the primitive, as the
 * sheet-pattern says. On desktop there is no Sheet at all; the panel is a `div` that animates
 * the width, and this button only toggles the persisted state `ChatSidebar` reads.
 *
 * That was the missing separation: a single `open`, shared between a Sheet and
 * a layout, forced the Sheet to be controlled.
 */
export function ChatTrigger({
  onClick,
  isOpen,
}: ChatTriggerProps): React.JSX.Element {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <Sheet>
        <SheetTrigger
          render={
            <Button
              data-slot="chat-trigger"
              data-testid="chat-trigger-btn"
              variant="outline"
              size="sm"
              className="shadow-none"
            />
          }
        >
          <ChatCircleIcon data-icon="inline-start" />
          <span>{m.chat_trigger_assistant()}</span>
        </SheetTrigger>
        <SheetContent
          side="right"
          data-slot="chat-sidebar"
          data-testid="chat-sidebar"
          className="flex flex-col p-0 gap-0 sm:max-w-md"
          // The panel already has "Fechar chat" in the header; the Sheet X sat
          // on top of it and intercepted the click.
          showCloseButton={false}
        >
          <ChatSheetBody />
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Button
      data-slot="chat-trigger"
      data-testid="chat-trigger-btn"
      variant="outline"
      aria-pressed={isOpen}
      // Open, the button paints like `default`: the state comes from `aria-pressed`.
      size="sm"
      className="shadow-none aria-pressed:border-transparent aria-pressed:bg-primary dark:aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/80"
      onClick={onClick}
    >
      <ChatCircleIcon data-icon="inline-start" />
      <span>{m.chat_trigger_assistant()}</span>
    </Button>
  )
}

function ChatSheetBody(): React.JSX.Element {
  return (
    <React.Fragment>
      <SheetHeader className="sr-only">
        <SheetTitle>{m.chat_trigger_ai_assistant()}</SheetTitle>
        <SheetDescription>
          {m.chat_trigger_talk_artificial_intelligence_assistant()}
        </SheetDescription>
      </SheetHeader>
      <ChatPanel sheetClose />
    </React.Fragment>
  )
}
