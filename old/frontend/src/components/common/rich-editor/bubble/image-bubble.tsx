import {
  AlignLeftIcon,
  AlignRightIcon,
  SlidersHorizontalIcon,
  TextAlignCenterIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { BubbleMenu } from '@tiptap/react/menus'
import * as React from 'react'

import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { ImageAlign, ImageAttributes } from '@lowcodejs/shared'
import { RichTextImage } from '@lowcodejs/shared'

import { ImageDialog } from '../image-dialog'
import { ToolbarButton } from '../toolbar-button'

type ImageBubbleProps = {
  readonly editor: Editor
}

export function ImageBubble({ editor }: ImageBubbleProps): React.JSX.Element {
  // `key={nonce}` remounts the dialog on every open: without it the second
  // image would open with the values of the first (dialog-pattern, rule 12).
  const imageRequest = useRequestedTarget<
    Partial<ImageAttributes>,
    DialogHandle
  >(createDialogHandle)
  const target = imageRequest.target

  // A node attribute, not `setTextAlign`: `TextAlign` only covers `heading` and
  // `paragraph`, so aligning through it did not touch the image.
  function align(value: ImageAlign): void {
    editor.chain().focus().updateAttributes('image', { align: value }).run()
  }

  function openProperties(): void {
    imageRequest.request(
      RichTextImage.getAttributes({ attrs: editor.getAttributes('image') }),
    )
  }

  return (
    <React.Fragment>
      <BubbleMenu
        editor={editor}
        pluginKey="imageBubble"
        shouldShow={(props) => props.editor.isActive('image')}
      >
        <div
          data-slot="editor-image-bubble"
          data-testid="rich-editor-image-bubble"
          className="bubble-menu"
        >
          <ToolbarButton
            icon={AlignLeftIcon}
            tooltip={m.editor_image_bubble_align_left()}
            action={() => align('left')}
          />
          <ToolbarButton
            icon={TextAlignCenterIcon}
            tooltip={m.editor_image_bubble_center()}
            action={() => align('center')}
          />
          <ToolbarButton
            icon={AlignRightIcon}
            tooltip={m.editor_image_bubble_align_right()}
            action={() => align('right')}
          />
          <ToolbarButton
            icon={SlidersHorizontalIcon}
            tooltip={m.editor_image_bubble_properties()}
            action={openProperties}
          />
          <ToolbarButton
            icon={TrashIcon}
            tooltip={m.common_remove()}
            action={() => editor.chain().focus().deleteSelection().run()}
          />
        </div>
      </BubbleMenu>

      {/* Sibling of BubbleMenu: inside it the dialog would die along with the bubble. */}
      {target && (
        <ImageDialog
          key={target.nonce}
          handle={imageRequest.handle}
          defaultValues={target.item}
          onSubmit={(attributes) =>
            editor.chain().focus().updateAttributes('image', attributes).run()
          }
        />
      )}
    </React.Fragment>
  )
}
