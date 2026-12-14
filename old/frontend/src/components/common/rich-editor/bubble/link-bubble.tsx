import {
  ArrowSquareOutIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { BubbleMenu } from '@tiptap/react/menus'
import { useState } from 'react'

import { truncateText } from '#/components/common/truncated-text'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'

import { LinkEditBlock } from '../link-edit-block'
import { useMarkAttribute } from '../mark-attribute'
import { ToolbarButton } from '../toolbar-button'

type LinkDisplayProps = {
  readonly editor: Editor
}

function LinkDisplay({ editor }: LinkDisplayProps): React.JSX.Element {
  const href = useMarkAttribute(editor, 'link', 'href') ?? ''
  return (
    <span
      className="max-w-50 truncate px-2 text-xs text-muted-foreground"
      title={href}
    >
      {truncateText(href, 30)}
    </span>
  )
}

type LinkBubbleProps = {
  readonly editor: Editor
}

export function LinkBubble({ editor }: LinkBubbleProps): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const rawHref = useMarkAttribute(editor, 'link', 'href')
  const linkTarget = useMarkAttribute(editor, 'link', 'target')
  let safeHref: string | undefined
  if (rawHref !== undefined && isSafeHref(rawHref)) safeHref = rawHref

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="linkBubble"
      shouldShow={(props) => props.editor.isActive('link')}
    >
      <div
        data-slot="editor-link-bubble"
        data-testid="rich-editor-link-bubble"
        className="bubble-menu"
      >
        <LinkDisplay editor={editor} />

        {/* Navigation is a real link: it opens in a new tab through the browser
            itself (Ctrl+click, context menu). The attribute comes raw from the
            document, which may have been saved before the scheme guard existed;
            without a safe href the link has no destination. */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                nativeButton={false}
                aria-label={m.editor_link_bubble_open()}
                render={(props) => (
                  // The icon is the `children` of TooltipTrigger, which Base UI
                  // hands over in the `render` props; the name comes from aria-label.
                  <a
                    {...props}
                    // Base UI puts `role="button"` on a non-native element:
                    // undone so the link stays a link (`components/ui/pagination.tsx`).
                    role={undefined}
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {props.children}
                  </a>
                )}
              />
            }
          >
            <ArrowSquareOutIcon />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {m.editor_link_bubble_open()}
          </TooltipContent>
        </Tooltip>

        <Popover
          open={editing}
          onOpenChange={setEditing}
        >
          <PopoverTrigger
            render={
              <ToolbarButton
                icon={PencilIcon}
                tooltip={m.common_edit()}
              />
            }
          />
          <PopoverContent
            align="start"
            className="w-72 p-2"
          >
            <LinkEditBlock
              defaultUrl={rawHref ?? ''}
              defaultTarget={linkTarget}
              onSubmit={(url, _text, openInNewTab) => {
                let target: string | null = null
                if (openInNewTab) {
                  target = '_blank'
                }
                editor
                  .chain()
                  .focus()
                  .extendMarkRange('link')
                  .setLink({
                    href: url,
                    target,
                  })
                  .run()
                setEditing(false)
              }}
            />
          </PopoverContent>
        </Popover>

        <ToolbarButton
          icon={TrashIcon}
          tooltip={m.editor_link_bubble_remove_link()}
          action={() => editor.chain().focus().unsetLink().run()}
        />
      </div>
    </BubbleMenu>
  )
}
