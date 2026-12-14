import { useId, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'

type LinkEditBlockProps = {
  readonly defaultUrl?: string
  readonly defaultText?: string
  readonly defaultTarget?: string
  readonly onSubmit: (
    url: string,
    text?: string,
    openInNewTab?: boolean,
  ) => void
}

export function LinkEditBlock({
  defaultUrl = '',
  defaultText = '',
  defaultTarget,
  onSubmit,
}: LinkEditBlockProps): React.JSX.Element {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  const [url, setUrl] = useState(defaultUrl)
  const [text, setText] = useState(defaultText)
  const [openInNewTab, setOpenInNewTab] = useState(defaultTarget === '_blank')
  const urlId = useId()
  const textId = useId()
  const newTabId = useId()

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault()
    // The popover goes out in a DOM portal, but it is still a child in the React
    // tree, and propagation follows the tree: without stopping here, saving the
    // link would also submit the form that hosts the editor.
    e.stopPropagation()
    const href = url.trim()
    if (!href) return

    // The single funnel for both link entry points: the toolbar and the link
    // bubble. Rejecting here is what closes the `insertContent` path, which
    // builds the mark by hand and therefore does **not** go through `Link`'s
    // `isAllowedUri`: the forbidden scheme would enter the document and come
    // out in the saved markdown, even with rendering neutralized.
    if (!isSafeHref(href)) {
      toast.error(m.editor_link_edit_block_use_http_https_mailto())
      return
    }

    onSubmit(href, text.trim() || undefined, openInNewTab)
  }

  return (
    <form
      data-slot="editor-link-edit-block"
      data-testid="rich-editor-link-edit"
      onSubmit={handleSubmit}
      className="p-1"
    >
      <FieldGroup className="gap-2">
        <Field>
          <FieldLabel
            htmlFor={urlId}
            className="sr-only"
          >
            {m.editor_link_edit_block_link_address()}
          </FieldLabel>
          <Input
            id={urlId}
            type="url"
            placeholder="https://..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            ref={focusOnMount}
          />
        </Field>
        <Field>
          <FieldLabel
            htmlFor={textId}
            className="sr-only"
          >
            {m.editor_link_edit_block_link_text()}
          </FieldLabel>
          <Input
            id={textId}
            type="text"
            placeholder={m.editor_link_edit_block_text_optional()}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={newTabId}
            checked={openInNewTab}
            onCheckedChange={setOpenInNewTab}
          />
          <FieldLabel htmlFor={newTabId}>
            {m.editor_link_edit_block_open_new_tab()}
          </FieldLabel>
        </Field>
        <Button
          type="submit"
          disabled={!url.trim()}
        >
          {m.common_apply()}
        </Button>
      </FieldGroup>
    </form>
  )
}
