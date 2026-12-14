import { HighlighterIcon, PaletteIcon } from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { BubbleMenu } from '@tiptap/react/menus'

import { m } from '#/paraglide/messages.js'

import { ColorPicker } from '../color-picker'
import { LinkPopover } from '../link-popover'
import { useMarkAttribute } from '../mark-attribute'
import {
  ALIGN_BUTTONS,
  FormatButtons,
  MARK_BUTTONS,
  applyHighlight,
  applyTextColor,
} from '../toolbar'
import { ToolbarButton } from '../toolbar-button'

type TextBubbleProps = {
  readonly editor: Editor
}

export function TextBubble({ editor }: TextBubbleProps): React.JSX.Element {
  const textColor = useMarkAttribute(editor, 'textStyle', 'color')
  const highlightColor = useMarkAttribute(editor, 'highlight', 'color')
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="textBubble"
      shouldShow={(props) => {
        const { from, to } = props.state.selection
        if (from === to) return false
        if (props.editor.isActive('image')) return false
        if (props.editor.isActive('table')) return false
        return true
      }}
    >
      <div
        data-slot="editor-text-bubble"
        data-testid="rich-editor-text-bubble"
        className="bubble-menu"
      >
        <FormatButtons
          editor={editor}
          buttons={MARK_BUTTONS}
        />
        <LinkPopover editor={editor} />

        <ColorPicker
          value={textColor}
          onChange={(color) => applyTextColor(editor, color)}
        >
          <ToolbarButton
            icon={PaletteIcon}
            tooltip={m.editor_text_bubble_color()}
          />
        </ColorPicker>

        <ColorPicker
          highlight
          value={highlightColor}
          onChange={(color) => applyHighlight(editor, color)}
        >
          <ToolbarButton
            icon={HighlighterIcon}
            tooltip={m.editor_text_bubble_highlight()}
          />
        </ColorPicker>

        <FormatButtons
          editor={editor}
          buttons={ALIGN_BUTTONS.slice(0, 3)}
        />
      </div>
    </BubbleMenu>
  )
}
