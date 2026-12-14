import {
  FileTextIcon,
  PresentationChartIcon,
  TableIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import { cn } from '#/lib/cn'
import type { DialogHandle } from '#/lib/dialog-handle'
import { GOOGLE_DOCUMENT_KIND } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type { Merge, ValueOf } from '@lowcodejs/shared'

type DocumentKind = ValueOf<typeof GOOGLE_DOCUMENT_KIND>

type GoogleDriveCreateDialogProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  {
    readonly busy: boolean
    /** Resolves `true` when the document and its row were created. */
    readonly onCreate: (kind: DocumentKind, title: string) => Promise<boolean>
  }
>

const KINDS = [
  {
    kind: GOOGLE_DOCUMENT_KIND.DOCUMENT,
    icon: FileTextIcon,
    name: m.tables_google_drive_kind_document,
    description: m.tables_google_drive_kind_document_description,
    color: 'text-blue-600',
  },
  {
    kind: GOOGLE_DOCUMENT_KIND.SPREADSHEET,
    icon: TableIcon,
    name: m.tables_google_drive_kind_spreadsheet,
    description: m.tables_google_drive_kind_spreadsheet_description,
    color: 'text-green-600',
  },
  {
    kind: GOOGLE_DOCUMENT_KIND.PRESENTATION,
    icon: PresentationChartIcon,
    name: m.tables_google_drive_kind_presentation,
    description: m.tables_google_drive_kind_presentation_description,
    color: 'text-amber-500',
  },
] as const

/** "Criar novo documento": the title and one of the three Google document types. */
export function GoogleDriveCreateDialog({
  opener,
  busy,
  onCreate,
}: GoogleDriveCreateDialogProps): React.JSX.Element {
  return (
    <Dialog handle={opener.handle}>
      <DialogContent
        finalFocus={opener.finalFocus}
        data-testid="google-drive-create-dialog"
      >
        <GoogleDriveCreateContent
          busy={busy}
          onCreate={onCreate}
          onDone={() => opener.handle.close()}
        />
      </DialogContent>
    </Dialog>
  )
}

function GoogleDriveCreateContent({
  busy,
  onCreate,
  onDone,
}: {
  readonly busy: boolean
  readonly onCreate: (kind: DocumentKind, title: string) => Promise<boolean>
  readonly onDone: () => void
}): React.JSX.Element {
  const [title, setTitle] = React.useState('')
  const [kind, setKind] = React.useState<DocumentKind>(
    GOOGLE_DOCUMENT_KIND.DOCUMENT,
  )
  const canSubmit = title.trim().length > 0 && !busy

  async function submit(): Promise<void> {
    if (!canSubmit) return
    const created = await onCreate(kind, title.trim())
    if (created) onDone()
  }

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{m.tables_google_drive_create_title()}</DialogTitle>
        <DialogDescription>
          {m.tables_google_drive_create_description()}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="google-drive-title">
            {m.tables_google_drive_create_title_label()}
          </FieldLabel>
          <Input
            id="google-drive-title"
            value={title}
            maxLength={255}
            placeholder={m.tables_google_drive_create_title_placeholder()}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
            data-testid="google-drive-title-input"
          />
        </Field>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            {m.tables_google_drive_create_type_label()}
          </span>
          <div
            role="radiogroup"
            className="grid gap-2 sm:grid-cols-3"
          >
            {KINDS.map((option) => (
              <button
                key={option.kind}
                type="button"
                role="radio"
                aria-checked={kind === option.kind}
                onClick={() => setKind(option.kind)}
                data-testid={`google-drive-kind-${option.kind}`}
                className={cn(
                  'flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors',
                  kind === option.kind && 'border-primary bg-primary/5',
                  kind !== option.kind && 'hover:bg-muted',
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  <option.icon
                    className={option.color}
                    weight="fill"
                  />
                  {option.name()}
                </span>
                <span className="text-xs text-muted-foreground">
                  {option.description()}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          {m.common_cancel()}
        </DialogClose>
        <Button
          onClick={() => void submit()}
          disabled={!canSubmit}
          data-testid="google-drive-create-submit"
        >
          {busy && <Spinner data-icon="inline-start" />}
          {m.tables_google_drive_create_submit()}
        </Button>
      </DialogFooter>
    </React.Fragment>
  )
}
