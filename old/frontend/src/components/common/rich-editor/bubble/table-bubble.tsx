import {
  ColumnsIcon,
  ColumnsPlusLeftIcon,
  ColumnsPlusRightIcon,
  IntersectIcon,
  RowsPlusBottomIcon,
  RowsPlusTopIcon,
  TrashIcon,
  XSquareIcon,
} from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { BubbleMenu } from '@tiptap/react/menus'

import { Separator } from '#/components/ui/separator'
import { m } from '#/paraglide/messages.js'

import { ToolbarButton } from '../toolbar-button'

type TableBubbleProps = {
  readonly editor: Editor
}

export function TableBubble({ editor }: TableBubbleProps): React.JSX.Element {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableBubble"
      shouldShow={(props) => props.editor.isActive('table')}
    >
      <div
        data-slot="editor-table-bubble"
        data-testid="rich-editor-table-bubble"
        className="bubble-menu"
      >
        <ToolbarButton
          icon={ColumnsPlusLeftIcon}
          tooltip={m.editor_table_bubble_column_before()}
          action={() => editor.chain().focus().addColumnBefore().run()}
        />
        <ToolbarButton
          icon={ColumnsPlusRightIcon}
          tooltip={m.editor_table_bubble_column_after()}
          action={() => editor.chain().focus().addColumnAfter().run()}
        />
        <ToolbarButton
          icon={XSquareIcon}
          tooltip={m.editor_table_bubble_remove_column()}
          action={() => editor.chain().focus().deleteColumn().run()}
        />

        <Separator
          orientation="vertical"
          className="mx-0.5 h-6"
        />

        <ToolbarButton
          icon={RowsPlusTopIcon}
          tooltip={m.editor_table_bubble_row_before()}
          action={() => editor.chain().focus().addRowBefore().run()}
        />
        <ToolbarButton
          icon={RowsPlusBottomIcon}
          tooltip={m.editor_table_bubble_row_after()}
          action={() => editor.chain().focus().addRowAfter().run()}
        />
        <ToolbarButton
          icon={XSquareIcon}
          tooltip={m.editor_table_bubble_remove_row()}
          action={() => editor.chain().focus().deleteRow().run()}
        />

        <Separator
          orientation="vertical"
          className="mx-0.5 h-6"
        />

        <ToolbarButton
          icon={IntersectIcon}
          tooltip={m.editor_table_bubble_merge_cells()}
          action={() => editor.chain().focus().mergeCells().run()}
        />
        <ToolbarButton
          icon={ColumnsIcon}
          tooltip={m.editor_table_bubble_split_cell()}
          action={() => editor.chain().focus().splitCell().run()}
        />

        <Separator
          orientation="vertical"
          className="mx-0.5 h-6"
        />

        <ToolbarButton
          icon={TrashIcon}
          tooltip={m.editor_table_bubble_remove_table()}
          action={() => editor.chain().focus().deleteTable().run()}
        />
      </div>
    </BubbleMenu>
  )
}
