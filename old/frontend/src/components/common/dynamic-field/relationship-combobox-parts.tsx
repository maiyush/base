import { PlusIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import { ComboboxInput } from '#/components/ui/combobox'
import { Field, FieldDescription } from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import { useTablePermission } from '#/hooks/use-table-permission'
import { cn } from '#/lib/cn'
import { createDialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RelatedRowCreateDialog } from './related-row-create-dialog'
import { TableRowFieldLabel } from './table-row-field-label'

// The pieces the default RELATIONSHIP field and the cascade one share.

/** The spinner over the input while the search first page loads. */
export function ComboboxInputSpinner(): React.JSX.Element {
  return (
    <div className="absolute right-10 top-1/2 -translate-y-1/2">
      <Spinner className="opacity-50" />
    </div>
  )
}

/**
 * The single mode input. The picked label is drawn in a `<span>` on top
 * while there is no search; the input text and placeholder stay transparent,
 * otherwise the same label showed doubled under it.
 */
export function SingleRowInput({
  id,
  required,
  disabled,
  selectedLabel,
  emptyPlaceholder,
  search,
  hasValue,
}: {
  readonly id: string
  readonly required: boolean
  readonly disabled?: boolean
  readonly selectedLabel: string
  readonly emptyPlaceholder: string
  readonly search: string
  readonly hasValue: boolean
}): React.JSX.Element {
  const showLabel = Boolean(selectedLabel) && !search
  return (
    <React.Fragment>
      <ComboboxInput
        id={id}
        aria-required={required || undefined}
        disabled={disabled}
        placeholder={selectedLabel || emptyPlaceholder}
        showClear={hasValue}
        className={cn(
          showLabel &&
            '[&_input]:text-transparent [&_input]:placeholder:text-transparent',
        )}
      />
      {showLabel && (
        <span className="pointer-events-none absolute top-1/2 left-3 max-w-[calc(100%-4rem)] -translate-y-1/2 truncate text-sm">
          {selectedLabel}
        </span>
      )}
    </React.Fragment>
  )
}

/**
 * The "Novo registro" at the end of the list. Opens on `pointerdown`, not on click:
 * the click would close the combobox first, taking the item with it.
 */
export function NewRelatedRecordOption({
  onOpen,
}: {
  readonly onOpen: () => void
}): React.JSX.Element {
  return (
    <React.Fragment>
      <Separator />
      <div className="p-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2"
          onPointerDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onOpen()
          }}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
          }}
        >
          <PlusIcon data-icon="inline-start" />
          <span>{m.common_new_record()}</span>
        </Button>
      </div>
    </React.Fragment>
  )
}

type RelatedRowCreate = {
  readonly option: React.ReactNode
  readonly renderDialog: (
    onCreated: (row: WorkspaceRowShowResponse) => void,
  ) => React.ReactNode
}

/**
 * The combobox "Novo registro" and the Sheet it opens. It only exists when the
 * field allows creating, is not disabled and the user can create a record on the
 * related table. `option` goes inside `ComboboxContent`; the dialog goes
 * outside `Combobox`, which would unmount the Sheet when closing the list.
 */
export function useRelatedRowCreate(
  field: FieldRecord,
  disabled: boolean | undefined,
  relatedTable: WorkspaceTableShowResponse | undefined,
): RelatedRowCreate {
  const relatedPermission = useTablePermission(relatedTable)
  const [handle] = React.useState(createDialogHandle)

  if (
    !field.allowCreateRelationshipRecords ||
    disabled ||
    !relatedTable ||
    !relatedPermission.can('CREATE_ROW')
  ) {
    return { option: null, renderDialog: () => null }
  }

  return {
    option: <NewRelatedRecordOption onOpen={() => handle.open(null)} />,
    renderDialog: (onCreated) => (
      <RelatedRowCreateDialog
        handle={handle}
        table={relatedTable}
        onCreated={onCreated}
      />
    ),
  }
}

export function RelationshipNotConfigured({
  field,
}: {
  readonly field: FieldRecord
}): React.JSX.Element {
  return (
    <Field data-slot="table-row-relationship-field">
      <TableRowFieldLabel field={field} />
      <FieldDescription>
        {m.rows_relationship_combobox_parts_relationship_not_configured()}
      </FieldDescription>
    </Field>
  )
}
