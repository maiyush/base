import { CodeIcon, CopyIcon } from '@phosphor-icons/react'
import React from 'react'

import { AspectRatio } from '#/components/ui/aspect-ratio'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel, FieldTitle } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '#/components/ui/input-group'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import type { DialogHandle } from '#/lib/dialog-handle'
import { copyText, shareUrl } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { EmbedCode } from './embed-code'

type EmbedCodeDialogProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly tableName: string }
>

/**
 * Code to embed the table on another site. The menu only copied the
 * `<iframe>` silently: when the browser refused the clipboard
 * there was nowhere to get the code from, nor a way to see what would be embedded.
 */
export function EmbedCodeDialog({
  opener,
  tableName,
}: EmbedCodeDialogProps): React.JSX.Element {
  return (
    <Dialog handle={opener.handle}>
      <DialogContent
        finalFocus={opener.finalFocus}
        className="w-full sm:max-w-2xl"
      >
        <EmbedCodeContent tableName={tableName} />
      </DialogContent>
    </Dialog>
  )
}

function EmbedCodeContent({
  tableName,
}: {
  readonly tableName: string
}): React.JSX.Element {
  // The table with the workspace prefix, and without the screen query (page,
  // filters) that `location.href` carried.
  const embedUrl = shareUrl(window.location.pathname.replace(/^\/w\/[^/]+/, ''))
  const iframeCode = EmbedCode.iframe(embedUrl, tableName)

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CodeIcon className="size-5" />
          {m.tables_embed_code_dialog_embed_code()}
        </DialogTitle>
        <DialogDescription>
          {m.tables_embed_code_dialog_paste_code_html_site_where({ tableName })}
        </DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor="embed-code">
          {m.tables_embed_code_dialog_code()}
        </FieldLabel>
        <InputGroup>
          <InputGroupTextarea
            id="embed-code"
            readOnly
            value={iframeCode}
            rows={3}
            className="font-mono text-xs"
            onFocus={(event) => event.currentTarget.select()}
          />
          <InputGroupAddon
            align="block-end"
            className="justify-end border-t"
          >
            <InputGroupButton
              variant="default"
              size="sm"
              onClick={() =>
                void copyText(iframeCode, {
                  title: m.tables_embed_code_copied(),
                  description: m.tables_embed_code_copied_description(),
                })
              }
            >
              <CopyIcon data-icon="inline-start" />
              {m.tables_embed_code_dialog_copy_code()}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </Field>

      <div className="flex flex-col gap-2">
        <FieldTitle>{m.common_preview()}</FieldTitle>
        <AspectRatio
          ratio={16 / 9}
          className="w-full overflow-hidden rounded-md border"
        >
          <iframe
            src={embedUrl}
            title={m.tables_embed_code_dialog_preview({ tableName })}
            className="absolute inset-0 size-full"
          />
        </AspectRatio>
      </div>
    </React.Fragment>
  )
}
