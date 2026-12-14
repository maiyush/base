import { CodeIcon, MarkdownLogoIcon } from '@phosphor-icons/react'
import type {
  AnyExtension,
  Content,
  Extensions,
  Editor as TiptapEditor,
} from '@tiptap/core'
import { Extension } from '@tiptap/core'
import CharacterCount from '@tiptap/extension-character-count'
import Placeholder from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import { Plugin } from '@tiptap/pm/state'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import React, { useRef, useState } from 'react'
import { toast } from 'sonner'

import { RichText, RichTextContent } from '#/components/common/rich-text'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { Textarea } from '#/components/ui/textarea'
import { useRequiredContext } from '#/hooks/use-required-context'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import { RichTextSchema } from '@lowcodejs/shared'

import { ImageBubble } from './bubble/image-bubble'
import { LinkBubble } from './bubble/link-bubble'
import { TableBubble } from './bubble/table-bubble'
import { TextBubble } from './bubble/text-bubble'
import './editor.css'
import type { MentionConfig } from './extensions/mention'
import { MentionResolvers, buildMentionExtension } from './extensions/mention'
import { EditorToolbar as ToolbarButtons } from './toolbar'
import { uploadFile } from './upload'

export type EditorMode = 'rich' | 'markdown' | 'html' | 'preview'

const MODE_LABELS: Record<EditorMode, () => string> = {
  rich: m.editor_mode_rich,
  markdown: () => 'Markdown',
  html: () => 'HTML',
  preview: m.editor_mode_preview,
}

// --- Internal editor pieces ---

type CharCountViewProps = {
  readonly editor: TiptapEditor
}

function CharCountView({ editor }: CharCountViewProps): React.JSX.Element {
  // `useEditorState`, not `editor.storage` read in render: the editor object
  // is stable, so the React Compiler kept the first count and nothing
  // re-rendered on a transaction; the counter stayed at 0 while typing
  // (_doc-lib/tiptap.md#guides/performance, tiptap.dev/docs/guides/performance).
  const charCount = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current.storage.characterCount?.characters() ?? 0,
  })

  return (
    <div
      data-slot="editor-char-count"
      className="flex justify-end px-3 py-1 text-xs text-muted-foreground border-t"
    >
      {m.editor_characters({ charCount })}
    </div>
  )
}

type BubbleViewProps = {
  readonly editor: TiptapEditor
}

function BubbleView({ editor }: BubbleViewProps): React.JSX.Element {
  return (
    <>
      <TextBubble editor={editor} />
      <LinkBubble editor={editor} />
      <ImageBubble editor={editor} />
      <TableBubble editor={editor} />
    </>
  )
}

// --- Mode tabs ---

type ModeTabsViewProps = {
  readonly mode: EditorMode
  readonly availableModes: ReadonlyArray<EditorMode>
  readonly onChange: (mode: EditorMode) => void
}

function ModeTabsView({
  mode,
  availableModes,
  onChange,
}: ModeTabsViewProps): React.JSX.Element {
  // Real tabs (role=tab, arrows): they were loose buttons, and the screen
  // reader did not say which mode was active.
  return (
    <Tabs
      data-slot="editor-mode-tabs"
      value={mode}
      onValueChange={(value) => {
        const next = availableModes.find((option) => option === value)
        if (next) onChange(next)
      }}
      className="gap-0 border-b"
    >
      <TabsList
        variant="line"
        aria-label={m.editor_editor_mode()}
        className="h-auto gap-0 p-0"
      >
        {availableModes.map((option) => (
          <TabsTrigger
            key={option}
            value={option}
            className="flex-none rounded-none px-3 py-1.5 text-xs"
          >
            {MODE_LABELS[option]()}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

// --- Raw text (Markdown and HTML) ---

/** What changes between the two raw text modes: font, hint and footer. */
const SOURCE_MODES = {
  markdown: {
    className: 'font-sans text-sm',
    get placeholder(): string {
      return m.editor_markdown_placeholder()
    },
    spellCheck: true,
    icon: MarkdownLogoIcon,
    get footer(): string {
      return m.editor_markdown_footer()
    },
  },
  html: {
    className: 'font-mono text-xs md:text-xs',
    get placeholder(): string {
      return m.editor_html_placeholder()
    },
    spellCheck: false,
    icon: CodeIcon,
    get footer(): string {
      return m.editor_html_footer()
    },
  },
} as const

type SourceMode = keyof typeof SOURCE_MODES

type SourceTextareaProps = {
  readonly mode: SourceMode
  readonly value: string
  readonly onChange: (value: string) => void
  readonly ariaLabelledBy?: string
}

function SourceTextarea({
  mode,
  value,
  onChange,
  ariaLabelledBy,
}: SourceTextareaProps): React.JSX.Element {
  const config = SOURCE_MODES[mode]
  return (
    <Textarea
      aria-labelledby={ariaLabelledBy}
      className={cn(
        'field-sizing-fixed min-h-50 resize-none rounded-none border-0 bg-background p-4 leading-relaxed focus-visible:ring-0',
        config.className,
      )}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={config.placeholder}
      spellCheck={config.spellCheck}
    />
  )
}

function SourceFooter({
  mode,
}: {
  readonly mode: SourceMode
}): React.JSX.Element {
  const { icon: Icon, footer } = SOURCE_MODES[mode]
  return (
    <div className="flex items-center gap-1.5 px-3 py-1.5 border-t text-xs text-muted-foreground">
      <Icon className="size-3.5" />
      {footer}
    </div>
  )
}

// --- Local extensions ---

/**
 * Paste markdown as markdown.
 *
 * ProseMirror treats `text/plain` as plain text: `**bold**` goes in with the
 * literal asterisks, and the serializer then escapes them as
 * `\*\*bold\*\*`; without this, pasting makes things worse instead of better.
 *
 * With `text/html` on the clipboard (Word, Google Docs, a web page) this does
 * nothing: the paste already carries the markup, and the extensions'
 * `parseHTML` reads it better than any guess about the text.
 *
 * `handlePaste` and not `transformPastedText`: that one returns a string that
 * ProseMirror still inserts as text, which would only swap one literal for another.
 * And `transformPastedHTML` is not even called when only `text/plain` exists.
 */
const MarkdownPaste = Extension.create({
  name: 'markdownPaste',
  addProseMirrorPlugins() {
    const { editor } = this

    return [
      new Plugin({
        props: {
          handlePaste(view, event): boolean {
            const data = event.clipboardData
            const text = data?.getData('text/plain')

            if (!text || data?.getData('text/html')) return false

            // A URL pasted over a selection is Link's `linkOnPaste`, which turns the
            // selected span into a link. That is what the gesture is expected to do,
            // and going through here would replace it with the URL.
            if (!view.state.selection.empty && /^\S+$/.test(text.trim())) {
              return false
            }

            return editor.commands.insertContent(text, {
              contentType: 'markdown',
            })
          },
        },
      }),
    ]
  },
})

/**
 * The editor extensions: the shared rich-text schema plus what only editing
 * needs (placeholder, character count, Markdown modes and paste).
 *
 * Exported because the round-trip test needs exactly this list.
 */
export function buildEditorExtensions(
  placeholder: string,
  mention?: AnyExtension,
): Extensions {
  return [
    ...RichTextSchema.extensions(mention),
    Placeholder.configure({ placeholder }),
    CharacterCount,
    Markdown,
    MarkdownPaste,
  ]
}

// --- Apoio ---

function getMarkdownFromEditor(editor: TiptapEditor): string {
  return editor.getMarkdown()
}

/**
 * The stored value: Tiptap JSON (frontend.md §8, "Gravar"). An empty editor
 * stores `''`, so "required" validation keeps working on the string.
 */
function getContentFromEditor(editor: TiptapEditor): string {
  if (editor.isEmpty) return ''
  return JSON.stringify(editor.getJSON())
}

type EditorInput = {
  readonly content: Content
  readonly contentType: 'json' | 'markdown'
}

/**
 * The stored value as editor input: JSON doc when it is one, otherwise
 * Markdown from outside (legacy value, import).
 */
function toEditorInput(value: string | undefined): EditorInput {
  const parsed = RichTextContent.parse(value)
  if (parsed.kind === 'doc') return { content: parsed.doc, contentType: 'json' }
  if (parsed.kind === 'markdown') {
    return { content: parsed.markdown, contentType: 'markdown' }
  }
  return { content: '', contentType: 'markdown' }
}

function setStoredContent(
  editor: TiptapEditor,
  value: string | undefined,
): void {
  const input = toEditorInput(value)
  editor.commands.setContent(input.content, {
    contentType: input.contentType,
    emitUpdate: false,
  })
}

function getImageFilesFromDataTransfer(
  dataTransfer: DataTransfer | null,
): Array<File> {
  if (!dataTransfer) return []
  const collected: Array<File> = []

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const file = dataTransfer.files.item(i)
      if (file && file.type.startsWith('image/')) {
        collected.push(file)
      }
    }
  }

  if (collected.length === 0 && dataTransfer.items?.length) {
    for (const item of dataTransfer.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) collected.push(file)
      }
    }
  }

  return collected
}

async function uploadAndInsertImages(
  editor: TiptapEditor,
  files: Array<File>,
  at?: number,
): Promise<void> {
  for (const file of files) {
    const toastId = toast.loading(m.editor_uploading_image())
    try {
      const url = await uploadFile(file)
      // Dropping inserts where it landed. Through the selection, the freshly
      // inserted image (which stays selected) was replaced by the next one.
      if (at === undefined) {
        editor.chain().focus().setImage({ src: url }).run()
      } else {
        editor
          .chain()
          .focus()
          .insertContentAt(at, { type: 'image', attrs: { src: url } })
          .run()
      }
      toast.success(m.editor_image_inserted(), { id: toastId })
    } catch {
      toast.error(m.editor_error_uploading_image(), { id: toastId })
    }
  }
}

// --- Editor ---

export type EditorProps = {
  readonly value?: string
  readonly onChange?: (content: string) => void
  readonly placeholder?: string
  readonly className?: string
  readonly minHeight?: string
  readonly variant?: 'default' | 'compact'
  readonly focusKey?: string | number
  readonly debounceMs?: number
  readonly defaultMode?: EditorMode
  readonly availableModes?: ReadonlyArray<EditorMode>
  readonly mentions?: MentionConfig
  readonly onEditorReady?: (editor: TiptapEditor) => void
  /**
   * The parts the editor shows, in order: `EditorModeTabs`,
   * `EditorToolbar`, `EditorBody`, `EditorBubble`, `EditorCharCount`.
   * A missing part is a part that does not show (`_standards/frontend.md` §6.1).
   */
  readonly children: React.ReactNode
  /**
   * Id of the field label. The editable content is a contenteditable `div`, which
   * `<label htmlFor>` does not reach: without this the screen reader announced
   * only "editable", without saying which field.
   */
  readonly ariaLabelledBy?: string
}

/**
 * Attributes of the ProseMirror contenteditable `div`. `role="textbox"` +
 * `aria-multiline` say what it is; the label arrives through `aria-labelledby`.
 */
function buildEditableAttributes(
  ariaLabelledBy: string | undefined,
): Record<string, string> {
  const attributes: Record<string, string> = {
    role: 'textbox',
    'aria-multiline': 'true',
  }
  if (ariaLabelledBy) attributes['aria-labelledby'] = ariaLabelledBy
  return attributes
}

/**
 * Delays the call until `wait` ms without new calls. Generic over the arguments,
 * not the function: this way the parameter types come from `func` itself, without `any`.
 */
function debounce<TArgs extends ReadonlyArray<unknown>>(
  func: (...args: TArgs) => void,
  wait: number,
): (...args: TArgs) => void {
  let timeout: ReturnType<typeof setTimeout>
  return (...args: TArgs): void => {
    clearTimeout(timeout)
    timeout = setTimeout(() => func(...args), wait)
  }
}

export function Editor({
  value,
  onChange,
  placeholder = m.kit_editor_write_something(),
  className,
  variant = 'default',
  focusKey,
  debounceMs = 300,
  defaultMode = 'rich',
  availableModes = ['rich', 'markdown', 'html', 'preview'],
  mentions,
  onEditorReady,
  ariaLabelledBy,
  children,
}: EditorProps): React.JSX.Element | null {
  const [mode, setMode] = useState<EditorMode>(defaultMode)
  const [rawMd, setRawMd] = useState('')
  const [rawHtml, setRawHtml] = useState('')
  // State, not a ref: the preview renders the text of the mode it came from.
  const [previousMode, setPreviousMode] = useState<EditorMode>(defaultMode)

  const isControlled = value !== undefined && onChange !== undefined
  const onChangeRef = useRef(onChange)
  const isControlledRef = useRef(isControlled)

  /**
   * The last value (Tiptap JSON) this editor emitted.
   *
   * Syncing with the outside value compares **string to string**, and does not
   * reserialize the document to compare: the serializer normalizes (list marker,
   * trailing blank line), so reserializing would report a difference where nothing
   * changed, rewrite the content and throw the cursor to the start on every
   * keystroke. It starts with the same value as the `useEditor` `content`, so the
   * effect's first pass does nothing.
   */
  const emittedRef = useRef<string>((isControlled && value) || '')

  React.useEffect(() => {
    onChangeRef.current = onChange
    isControlledRef.current = isControlled
  }, [onChange, isControlled])

  /** Emits the editor document right away (mode switch, textarea). */
  const emitNow = (editor: TiptapEditor): void => {
    if (!isControlledRef.current) return
    const content = getContentFromEditor(editor)
    emittedRef.current = content
    onChangeRef.current?.(content)
  }

  const emitValue = (editor: TiptapEditor): void => {
    if (!isControlledRef.current) return
    const content = getContentFromEditor(editor)
    if (content === emittedRef.current) return
    emittedRef.current = content
    onChangeRef.current?.(content)
  }

  // The debounced `emitValue`, created on the first edit and not in render: it
  // reads refs when the timer fires (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  const debouncedEmitRef = useRef<((editor: TiptapEditor) => void) | null>(null)
  function onValueChange(editor: TiptapEditor): void {
    // `if`, not `??=`: compiler 1.0 does not compile `??=` (BuildHIR).
    if (debouncedEmitRef.current === null) {
      debouncedEmitRef.current = debounce(emitValue, debounceMs)
    }
    debouncedEmitRef.current(editor)
  }

  const mentionsEnabled = mentions?.enabled ?? false

  // Without mentions enabled the schema keeps the read-only mention node,
  // so stored mentions survive editing.
  let extensions = buildEditorExtensions(placeholder)
  if (mentionsEnabled) {
    extensions = buildEditorExtensions(placeholder, buildMentionExtension())
  }

  // Only the initial content: later values come in through `setStoredContent`.
  const [initialInput] = useState(() =>
    toEditorInput((isControlled && value) || ''),
  )

  const editorRef = useRef<TiptapEditor | null>(null)

  const ed = useEditor(
    {
      extensions,
      immediatelyRender: false,
      content: initialInput.content,
      contentType: initialInput.contentType,
      editorProps: {
        attributes: buildEditableAttributes(ariaLabelledBy),
        handlePaste: (_view, event) => {
          const files = getImageFilesFromDataTransfer(event.clipboardData)
          if (files.length === 0) return false
          const editor = editorRef.current
          if (!editor) return false
          event.preventDefault()
          void uploadAndInsertImages(editor, files)
          return true
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false
          const files = getImageFilesFromDataTransfer(event.dataTransfer)
          if (files.length === 0) return false
          const editor = editorRef.current
          if (!editor) return false
          event.preventDefault()
          const at = view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          })?.pos
          void uploadAndInsertImages(editor, files, at)
          return true
        },
      },
      onUpdate: ({ editor: editorInstance }) => {
        onValueChange(editorInstance)
      },
      // Leaving the editor delivers the value right away: the Save `mousedown` takes
      // focus before the click, and with only the debounce the form validated the
      // value from 300 ms earlier ("Texto e obrigatorio" with typed text).
      onBlur: ({ editor: editorInstance }) => {
        emitValue(editorInstance)
      },
    },
    [],
  )

  React.useEffect(() => {
    editorRef.current = ed ?? null
  }, [ed])

  // The editor keeps the current mention resolver (`MentionResolvers`).
  React.useEffect(() => {
    if (!ed || !mentions) return
    MentionResolvers.set(ed, mentions.resolvePage)
  }, [ed, mentions])

  // The outside value enters the editor (only in rich mode and without focus on it).
  React.useEffect(() => {
    if (!ed || !isControlled) return
    if (ed.isFocused) return
    if (mode !== 'rich') return
    const next = value || ''
    if (next === emittedRef.current) return
    emittedRef.current = next
    setStoredContent(ed, next)
  }, [value, ed, isControlled, mode])

  // A new `focusKey` reloads the outside content.
  const lastFocusKeyRef = useRef<typeof focusKey>(focusKey)
  React.useEffect(() => {
    if (!ed || !isControlled) return
    if (focusKey === undefined) return
    if (lastFocusKeyRef.current === focusKey) return
    lastFocusKeyRef.current = focusKey
    emittedRef.current = value || ''
    setStoredContent(ed, value)
  }, [value, ed, focusKey, isControlled])

  // With `focusKey`, the editor gets focus on mount and on every key change
  // (the opened channel, the comment being edited): it is focus management for a
  // user action, not page-load autofocus.
  // The focus goes in the next frame: when the control that opened the editor
  // unmounts (the comment's "Editar"), the Base UI Dialog sends focus back to
  // its popup in the next frame (`restoreFocus: 'popup'`,
  // FloatingFocusManager). A frame requested here runs after that one, so the
  // editor keeps the focus (VIEW-KANBAN-04).
  React.useEffect(() => {
    if (!ed || focusKey === undefined) return
    ed.commands.focus('end')
    const frame = requestAnimationFrame(() => {
      ed.commands.focus('end')
    })
    return (): void => cancelAnimationFrame(frame)
  }, [ed, focusKey])

  React.useEffect(() => {
    if (!ed) return
    onEditorReady?.(ed)
  }, [ed, onEditorReady])

  const handleModeChange = (newMode: EditorMode): void => {
    if (!ed || newMode === mode) return

    // Before switching, the content leaves the current mode: dispatch per mode
    // (code-style rule 6). `preview` only reads: leaving it syncs from the mode
    // before it, otherwise the edit made there gets lost on the way.
    const editor = ed
    const syncFromMode: Record<EditorMode, (target: EditorMode) => void> = {
      rich: (target) => {
        const md = getMarkdownFromEditor(editor)
        if (target === 'markdown') {
          setRawMd(md)
        } else if (target === 'html') {
          setRawHtml(editor.getHTML())
        }
      },
      markdown: (target) => {
        if (target === 'rich') {
          editor.commands.setContent(rawMd, {
            contentType: 'markdown',
            emitUpdate: false,
          })
          emitNow(editor)
        } else if (target === 'html') {
          editor.commands.setContent(rawMd, {
            contentType: 'markdown',
            emitUpdate: false,
          })
          setRawHtml(editor.getHTML())
        }
      },
      html: (target) => {
        // No `contentType`: the source here is HTML, and the markdown package's
        // `setContent` delegates to core when the type is not declared.
        if (target === 'rich') {
          editor.commands.setContent(rawHtml, { emitUpdate: false })
          emitNow(editor)
        } else if (target === 'markdown') {
          editor.commands.setContent(rawHtml, { emitUpdate: false })
          setRawMd(getMarkdownFromEditor(editor))
        }
      },
      preview: (target) => {
        const origin = previousMode
        if (origin === 'preview') return
        syncFromMode[origin](target)
      },
    }
    syncFromMode[mode](newMode)

    setPreviousMode(mode)
    setMode(newMode)
  }

  const handleRawMdChange = (newMd: string): void => {
    setRawMd(newMd)
    if (!isControlledRef.current || !ed) return
    ed.commands.setContent(newMd, {
      contentType: 'markdown',
      emitUpdate: false,
    })
    emitNow(ed)
  }

  const handleRawHtmlChange = (newHtml: string): void => {
    setRawHtml(newHtml)
    if (!isControlledRef.current || !ed) return
    ed.commands.setContent(newHtml, { emitUpdate: false })
    emitNow(ed)
  }

  if (!ed) return null

  let variantClass = ''
  let editorContentVariantClass = ''
  if (variant === 'compact') {
    variantClass = 'editor-compact'
    editorContentVariantClass = 'rounded-md border bg-background'
  }

  // The preview shows the text of the mode you came from.
  let previewContent = ''
  if (mode === 'preview') {
    const prev = previousMode
    if (prev === 'html') {
      previewContent = rawHtml
    } else if (prev === 'markdown') {
      previewContent = rawMd
    } else {
      previewContent = getContentFromEditor(ed)
    }
  }

  const context: EditorContextValue = {
    editor: ed,
    mode,
    availableModes,
    onModeChange: handleModeChange,
    rawMd,
    rawHtml,
    onRawMdChange: handleRawMdChange,
    onRawHtmlChange: handleRawHtmlChange,
    ariaLabelledBy,
    contentClassName: editorContentVariantClass,
    previewContent,
  }

  return (
    <EditorContext value={context}>
      <div
        data-slot="editor"
        data-testid="rich-editor"
        className={cn('w-full', variantClass, className)}
      >
        {children}
      </div>
    </EditorContext>
  )
}

// --- Partes ---

type EditorContextValue = {
  readonly editor: TiptapEditor | null
  readonly mode: EditorMode
  readonly availableModes: ReadonlyArray<EditorMode>
  readonly onModeChange: (mode: EditorMode) => void
  readonly rawMd: string
  readonly rawHtml: string
  readonly onRawMdChange: (value: string) => void
  readonly onRawHtmlChange: (value: string) => void
  readonly ariaLabelledBy?: string
  readonly contentClassName: string
  readonly previewContent: string
}

const EditorContext = React.createContext<EditorContextValue | null>(null)

function useEditorContext(consumer: string): EditorContextValue {
  return useRequiredContext(EditorContext, consumer, 'Editor')
}

/** The mode tabs (Write, Markdown, HTML, Preview). */
export function EditorModeTabs(): React.ReactNode {
  const { mode, availableModes, onModeChange } =
    useEditorContext('EditorModeTabs')
  if (availableModes.length < 2) return null
  return (
    <ModeTabsView
      mode={mode}
      availableModes={availableModes}
      onChange={onModeChange}
    />
  )
}

/** The formatting bar, in write mode. */
export function EditorToolbar(): React.ReactNode {
  const { editor, mode } = useEditorContext('EditorToolbar')
  if (mode !== 'rich' || !editor) return null
  return <ToolbarButtons editor={editor} />
}

/** The content of the current mode: rich editor, raw text or preview. */
export function EditorBody(): React.ReactNode {
  const context = useEditorContext('EditorBody')
  const { editor, mode } = context
  return (
    <>
      {mode === 'rich' && (
        <EditorContent
          editor={editor}
          className={cn(
            'prose prose-sm dark:prose-invert max-w-none w-full',
            context.contentClassName,
          )}
        />
      )}

      {mode === 'markdown' && (
        <SourceTextarea
          mode="markdown"
          value={context.rawMd}
          onChange={context.onRawMdChange}
          ariaLabelledBy={context.ariaLabelledBy}
        />
      )}

      {mode === 'html' && (
        <SourceTextarea
          mode="html"
          value={context.rawHtml}
          onChange={context.onRawHtmlChange}
          ariaLabelledBy={context.ariaLabelledBy}
        />
      )}

      {mode === 'preview' && (
        <RichText
          content={context.previewContent}
          className="p-4 min-h-50"
        />
      )}

      {mode === 'markdown' && <SourceFooter mode="markdown" />}
      {mode === 'html' && <SourceFooter mode="html" />}
    </>
  )
}

/** The floating menus for text, link, image and table. */
export function EditorBubble(): React.ReactNode {
  const { editor, mode } = useEditorContext('EditorBubble')
  if (mode !== 'rich' || !editor) return null
  return <BubbleView editor={editor} />
}

/** The character count, in the footer. */
export function EditorCharCount(): React.ReactNode {
  const { editor, mode } = useEditorContext('EditorCharCount')
  if (mode !== 'rich' || !editor) return null
  return <CharCountView editor={editor} />
}
