import { LinkIcon } from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useState } from 'react'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { m } from '#/paraglide/messages.js'

import { LinkEditBlock } from './link-edit-block'
import { useMarkAttribute } from './mark-attribute'
import { ToolbarButton } from './toolbar-button'

type LinkPopoverProps = {
  readonly editor: Editor
}

/**
 * The link button with the form in a Popover: the toolbar one and the text
 * bubble one. The bubble used `window.prompt('URL:')`, which did not go
 * through `LinkEditBlock`'s `isSafeHref` nor had "open in new tab".
 */
export function LinkPopover({ editor }: LinkPopoverProps): React.JSX.Element {
  // Controlled so it closes on apply, like the link bubble's "Editar": without
  // this the form stayed open until an Esc or an outside click.
  const [open, setOpen] = useState(false)
  const linkHref = useMarkAttribute(editor, 'link', 'href')
  const linkTarget = useMarkAttribute(editor, 'link', 'target')
  // Read through `useEditorState` (see `FormatButtons` in toolbar.tsx).
  const linkActive = useEditorState({
    editor,
    selector: ({ editor: current }) => current.isActive('link'),
  })

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
    >
      {/* The trigger is the toolbar button itself: a `<div>` around it was
          interactive inside interactive. */}
      <PopoverTrigger
        render={
          <ToolbarButton
            data-testid="editor-link-popover"
            icon={LinkIcon}
            tooltip={m.editor_link_popover_link()}
            isActive={linkActive}
          />
        }
      />
      <PopoverContent
        align="start"
        className="w-72 p-2"
      >
        <LinkEditBlock
          defaultUrl={linkHref ?? ''}
          defaultTarget={linkTarget}
          onSubmit={(url, text, openInNewTab) => {
            let target: string | null = null
            if (openInNewTab) {
              target = '_blank'
            }
            const chain = editor.chain().focus()
            if (text) {
              chain
                .insertContent({
                  type: 'text',
                  marks: [
                    {
                      type: 'link',
                      attrs: {
                        href: url,
                        target,
                      },
                    },
                  ],
                  text,
                })
                .run()
            } else {
              chain
                .setLink({
                  href: url,
                  target,
                })
                .run()
            }
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
