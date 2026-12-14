import {
  AlignLeftIcon,
  AlignRightIcon,
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  CaretDownIcon,
  HighlighterIcon,
  ImageIcon,
  ListIcon,
  ListNumbersIcon,
  MinusIcon,
  PaletteIcon,
  ParagraphIcon,
  QuotesIcon,
  TableIcon,
  TextAlignCenterIcon,
  TextAlignJustifyIcon,
  TextBIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Separator } from '#/components/ui/separator'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'

import { ColorPicker } from './color-picker'
import { ImageDialog } from './image-dialog'
import { LinkPopover } from './link-popover'
import { useMarkAttribute } from './mark-attribute'
import { TablePicker } from './table-picker'
import { ToolbarButton } from './toolbar-button'

type FormatButton = {
  readonly icon: Icon
  readonly tooltip: string
  readonly testId?: string
  readonly run: (editor: Editor) => void
  readonly isActive: (editor: Editor) => boolean
}

/** Inline marks: shared by the bar and the text bubble. */
export const MARK_BUTTONS: ReadonlyArray<FormatButton> = [
  {
    icon: TextBIcon,
    get tooltip(): string {
      return m.editor_toolbar_bold()
    },
    testId: 'rich-editor-bold-btn',
    run: (editor) => editor.chain().focus().toggleBold().run(),
    isActive: (editor) => editor.isActive('bold'),
  },
  {
    icon: TextItalicIcon,
    get tooltip(): string {
      return m.editor_toolbar_italic()
    },
    testId: 'rich-editor-italic-btn',
    run: (editor) => editor.chain().focus().toggleItalic().run(),
    isActive: (editor) => editor.isActive('italic'),
  },
  {
    icon: TextUnderlineIcon,
    get tooltip(): string {
      return m.editor_toolbar_underline()
    },
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
    isActive: (editor) => editor.isActive('underline'),
  },
  {
    icon: TextStrikethroughIcon,
    get tooltip(): string {
      return m.editor_toolbar_strike()
    },
    run: (editor) => editor.chain().focus().toggleStrike().run(),
    isActive: (editor) => editor.isActive('strike'),
  },
]

function alignButton(
  icon: Icon,
  tooltip: () => string,
  align: 'left' | 'center' | 'right' | 'justify',
): FormatButton {
  return {
    icon,
    get tooltip(): string {
      return tooltip()
    },
    run: (editor) => editor.chain().focus().setTextAlign(align).run(),
    isActive: (editor) => editor.isActive({ textAlign: align }),
  }
}

/** The text bubble uses only the first three (no Justify). */
export const ALIGN_BUTTONS: ReadonlyArray<FormatButton> = [
  alignButton(AlignLeftIcon, m.editor_toolbar_align_left, 'left'),
  alignButton(TextAlignCenterIcon, m.editor_toolbar_align_center, 'center'),
  alignButton(AlignRightIcon, m.editor_toolbar_align_right, 'right'),
  alignButton(TextAlignJustifyIcon, m.editor_toolbar_align_justify, 'justify'),
]

type FormatButtonsProps = {
  readonly editor: Editor
  readonly buttons: ReadonlyArray<FormatButton>
}

/** The formatting buttons of the bar and the text bubble. */
export function FormatButtons({
  editor,
  buttons,
}: FormatButtonsProps): React.JSX.Element {
  // The active marks are read inside `useEditorState`: read in render, with
  // the stable editor, the React Compiler kept the first answer and Ctrl+B
  // did not light the button (RTE-01; _doc-lib/tiptap.md#guides/performance).
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      buttons.map((button) => button.isActive(current)),
  })
  return (
    <>
      {buttons.map((button, index) => (
        <ToolbarButton
          key={button.tooltip}
          data-testid={button.testId}
          icon={button.icon}
          tooltip={button.tooltip}
          action={() => button.run(editor)}
          isActive={active[index] ?? false}
        />
      ))}
    </>
  )
}

function ToolbarSeparator(): React.JSX.Element {
  return (
    <Separator
      orientation="vertical"
      className="mx-1 h-6"
    />
  )
}

export function applyTextColor(
  editor: Editor,
  color: string | undefined,
): void {
  if (color) {
    editor.chain().focus().setColor(color).run()
    return
  }
  editor.chain().focus().unsetColor().run()
}

export function applyHighlight(
  editor: Editor,
  color: string | undefined,
): void {
  if (color) {
    editor.chain().focus().toggleHighlight({ color }).run()
    return
  }
  editor.chain().focus().unsetHighlight().run()
}

type EditorToolbarProps = {
  readonly editor: Editor
}

export function EditorToolbar({
  editor,
}: EditorToolbarProps): React.JSX.Element {
  // Same reason as `FormatButtons`: the state comes from the selector.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
      highlight: current.isActive('highlight'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'),
    }),
  })
  const textColor = useMarkAttribute(editor, 'textStyle', 'color')
  const highlightColor = useMarkAttribute(editor, 'highlight', 'color')
  return (
    <div
      data-slot="editor-toolbar"
      data-testid="rich-editor-toolbar"
      className="flex flex-wrap items-center gap-0.5 border-b px-1 py-1"
    >
      <ToolbarButton
        icon={ArrowUUpLeftIcon}
        tooltip={m.editor_toolbar_undo()}
        action={() => editor.chain().focus().undo().run()}
        disabled={!state.canUndo}
      />
      <ToolbarButton
        icon={ArrowUUpRightIcon}
        tooltip={m.editor_toolbar_redo()}
        action={() => editor.chain().focus().redo().run()}
        disabled={!state.canRedo}
      />

      <ToolbarSeparator />

      <HeadingDropdown editor={editor} />

      <ToolbarSeparator />

      <FormatButtons
        editor={editor}
        buttons={MARK_BUTTONS}
      />
      <ToolbarSeparator />

      <ColorPicker
        value={textColor}
        onChange={(color) => applyTextColor(editor, color)}
      >
        <ToolbarButton
          icon={PaletteIcon}
          tooltip={m.editor_toolbar_text_color()}
        />
      </ColorPicker>

      <ColorPicker
        highlight
        value={highlightColor}
        onChange={(color) => applyHighlight(editor, color)}
      >
        <ToolbarButton
          icon={HighlighterIcon}
          tooltip={m.editor_toolbar_highlight()}
          isActive={state.highlight}
        />
      </ColorPicker>

      <ToolbarSeparator />

      <FormatButtons
        editor={editor}
        buttons={ALIGN_BUTTONS}
      />

      <ToolbarSeparator />

      <ToolbarButton
        icon={ListIcon}
        tooltip={m.editor_toolbar_bulleted_list()}
        action={() => editor.chain().focus().toggleBulletList().run()}
        isActive={state.bulletList}
      />
      <ToolbarButton
        icon={ListNumbersIcon}
        tooltip={m.editor_toolbar_numbered_list()}
        action={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={state.orderedList}
      />
      <ToolbarSeparator />

      <LinkPopover editor={editor} />

      <ImageDialog
        render={
          <ToolbarButton
            icon={ImageIcon}
            tooltip={m.editor_toolbar_image()}
          />
        }
        onSubmit={(attributes) =>
          // `insertContent` with the raw node, not `setImage`: the
          // `@tiptap/extension-image` command only types `src`/`alt`/`title`, and the
          // new attributes would not fit there without augmenting the module.
          editor
            .chain()
            .focus()
            .insertContent({ type: 'image', attrs: attributes })
            .run()
        }
      />

      <TablePicker
        onInsert={(rows, cols) =>
          editor
            .chain()
            .focus()
            .insertTable({ rows, cols, withHeaderRow: true })
            .run()
        }
      >
        <ToolbarButton
          icon={TableIcon}
          tooltip={m.editor_toolbar_table()}
        />
      </TablePicker>

      <ToolbarSeparator />

      <ToolbarButton
        icon={QuotesIcon}
        tooltip={m.editor_toolbar_quote()}
        action={() => editor.chain().focus().toggleBlockquote().run()}
        isActive={state.blockquote}
      />
      <ToolbarButton
        icon={MinusIcon}
        tooltip={m.editor_toolbar_divider_line()}
        action={() => editor.chain().focus().setHorizontalRule().run()}
      />
    </div>
  )
}

const HEADING_COMMANDS: Record<string, (editor: Editor) => void> = {
  '1': (editor) => editor.chain().focus().setHeading({ level: 1 }).run(),
  '2': (editor) => editor.chain().focus().setHeading({ level: 2 }).run(),
  '3': (editor) => editor.chain().focus().setHeading({ level: 3 }).run(),
  paragraph: (editor) => editor.chain().focus().setParagraph().run(),
}

const HEADING_LEVELS = [1, 2, 3] as const

type HeadingDropdownProps = {
  readonly editor: Editor
}

function HeadingDropdown({ editor }: HeadingDropdownProps): React.JSX.Element {
  const level = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      HEADING_LEVELS.find((candidate) =>
        current.isActive('heading', { level: candidate }),
      ),
  })
  let current: string = m.editor_toolbar_text_style()
  let value = 'paragraph'
  if (level) {
    current = `H${level}`
    value = String(level)
  }

  // `setHeading` (not `toggleHeading`): picking the already checked level in a
  // radio group keeps the level, it does not go back to paragraph.
  function applyHeading(next: string): void {
    HEADING_COMMANDS[next]?.(editor)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            data-slot="editor-heading-dropdown"
            variant="ghost"
            aria-label={m.editor_toolbar_style({ current })}
          />
        }
      >
        {current}
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {/* `closeOnClick` on each item: a Base UI radio item keeps the menu open by
            default, and picking the block style is a one-shot choice (RTE-02;
            _doc-lib/base-ui.md#react/components/menu, "Close on click"). */}
        <DropdownMenuRadioGroup
          value={value}
          // Base UI types the radio value as `any`; the values are the ones below.
          onValueChange={(next: unknown) => applyHeading(textOf(next))}
        >
          <DropdownMenuRadioItem
            value="paragraph"
            closeOnClick
          >
            <ParagraphIcon />
            {m.editor_toolbar_paragraph()}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="1"
            closeOnClick
          >
            <TextHOneIcon />
            {m.editor_toolbar_heading_1()}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="2"
            closeOnClick
          >
            <TextHTwoIcon />
            {m.editor_toolbar_heading_2()}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="3"
            closeOnClick
          >
            <TextHThreeIcon />
            {m.editor_toolbar_heading_3()}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
