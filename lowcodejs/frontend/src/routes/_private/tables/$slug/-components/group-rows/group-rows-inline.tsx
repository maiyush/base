import { PlusIcon, TrashIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { DisabledReason } from '#/components/common/disabled-reason'
import {
  RowFormFieldCell,
  useSaveOnChangeForm,
} from '#/components/common/dynamic-field/render-row-form-field'
import { AutoSaveStatusIndicator } from '#/components/common/dynamic-table'
import { DataTableEmpty } from '#/components/common/table'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { FieldGroup, FieldTitle } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useAutoSave } from '#/hooks/use-auto-save'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import {
  useGroupRowCreateMutation,
  useGroupRowDeleteMutation,
  useGroupRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import type { RowValues } from '#/lib/table'
import { allRequiredFilled, resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  buildGroupRowDefaults,
  buildGroupRowPayload,
  groupFormFields,
  groupRowWriteOptions,
} from './group-row-form-helpers'

/**
 * The values of a group item are dynamic: the fields come from the group
 * configuration at runtime, so the map has no static shape.
 */
type GroupRowValues = RowValues

type GroupRowsInlineProps = {
  readonly tableSlug: string
  readonly rowId?: string
  readonly field: WorkspaceFieldShowResponse
  readonly table: WorkspaceTableShowResponse
  // Already persisted group items, embedded in the parent record (existingRow).
  // They seed the cards on edit; avoids a separate query with a stale cache.
  readonly initialItems?: Array<WorkspaceRowShowResponse>
  // Ensures the parent record exists (auto-save as a draft) and returns the
  // rowId. Used when adding the first item before saving the parent.
  readonly onEnsureParentRow: () => Promise<string | undefined>
  // Tells the parent a group item was added, so it does not
  // offer to discard the draft on leaving.
  readonly onChildAdded?: () => void
}

type ItemCardState = {
  readonly key: string
  readonly item: WorkspaceRowShowResponse | null
}

export function GroupRowsInline(
  props: GroupRowsInlineProps,
): React.JSX.Element {
  const {
    tableSlug,
    rowId,
    field,
    table,
    initialItems,
    onEnsureParentRow,
    onChildAdded,
  } = props

  const groupSlug = field.group?.slug

  const group: WorkspaceTableGroupResponse | undefined = table.groups?.find(
    (g) => g?.slug === groupSlug,
  )

  const { isFieldVisible } = useFieldVisibility()

  const formFields: Array<WorkspaceFieldShowResponse> = groupFormFields(
    group,
  ).filter((f) => isFieldVisible(f, 'form'))

  // Seeds the cards from the persisted items embedded in the parent record
  // (initialItems), ignoring the trashed ones (same filter as the list
  // endpoint). New cards (item===null) are added locally afterwards.
  const [cards, setCards] = React.useState<Array<ItemCardState>>(() =>
    (initialItems ?? [])
      .filter((item) => !item.trashedAt)
      .map((item) => ({ key: String(item._id), item })),
  )
  const tempKeyRef = React.useRef<number>(0)
  const [adding, setAdding] = React.useState<boolean>(false)

  const removeCard = (key: string): void => {
    setCards((prev) => prev.filter((c) => c.key !== key))
  }

  const isSingle = field.multiple === false
  const addDisabled = (isSingle && cards.length >= 1) || adding

  const handleAdd = async (): Promise<void> => {
    if (addDisabled) return
    setAdding(true)
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    let ensuredRowId = rowId
    if (!ensuredRowId) {
      try {
        ensuredRowId = await onEnsureParentRow()
      } catch (error) {
        setAdding(false)
        throw error
      }
    }
    if (ensuredRowId) {
      tempKeyRef.current += 1
      const key = `new-${tempKeyRef.current.toString()}`
      setCards((prev) => [...prev, { key, item: null }])
      onChildAdded?.()
    }
    setAdding(false)
  }

  if (!groupSlug || !group) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  return (
    <div
      data-slot="group-rows-inline"
      data-testid="group-rows-inline"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <FieldTitle className="ml-2">
          {resolveFieldLabel(field, 'form')}
        </FieldTitle>
        <DisabledReason
          reason={isSingle && cards.length >= 1 && m.rows_group_single_item()}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(): void => {
              void handleAdd()
            }}
            disabled={addDisabled}
          >
            {adding && <Spinner data-icon="inline-start" />}
            {!adding && <PlusIcon data-icon="inline-start" />}
            <span>{m.rows_group_rows_inline_add_item()}</span>
          </Button>
        </DisabledReason>
      </div>

      {cards.length === 0 && (
        <DataTableEmpty
          title={m.rows_group_rows_inline_no_item_added_use_add()}
          className="border p-4 md:p-4"
        />
      )}

      <div className="flex flex-col gap-3">
        {cards.map((card, index) => (
          <GroupItemCard
            key={card.key}
            index={index}
            tableSlug={tableSlug}
            rowId={rowId ?? ''}
            groupSlug={groupSlug}
            fields={formFields}
            item={card.item}
            onRemove={(): void => removeCard(card.key)}
          />
        ))}
      </div>
    </div>
  )
}

type GroupItemCardProps = {
  readonly index: number
  readonly tableSlug: string
  readonly rowId: string
  readonly groupSlug: string
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly item: WorkspaceRowShowResponse | null
  readonly onRemove: () => void
}

function GroupItemCard(props: GroupItemCardProps): React.JSX.Element {
  return (
    <UploadingProvider>
      <GroupItemCardContent {...props} />
    </UploadingProvider>
  )
}

// React Compiler 1.0 does not compile this component (ref read in a mutation onSuccess, disable of refs; measured
// with the compiler logger): the manual `useMemo`/`useCallback` stays
// (_standards/frontend.md §9.1).
function GroupItemCardContent({
  index,
  tableSlug,
  rowId,
  groupSlug,
  fields,
  item,
  onRemove,
}: GroupItemCardProps): React.JSX.Element {
  const isUploading = useIsUploading()

  const itemIdRef = React.useRef<string | undefined>(item?._id)

  const defaultValues = React.useMemo(
    (): GroupRowValues => buildGroupRowDefaults(fields, item),
    [fields, item],
  )

  const { form, isDirty, triggerSaveRef } = useSaveOnChangeForm(
    defaultValues,
    fields,
  )

  const create = useGroupRowCreateMutation(
    // eslint-disable-next-line react-hooks/refs -- `onSuccess` reads the ref when the mutation settles, not during render
    groupRowWriteOptions(m.rows_group_row_save_error(), {
      onSuccess: (data) => {
        if (!itemIdRef.current) itemIdRef.current = data._id
      },
    }),
  )

  const update = useGroupRowUpdateMutation(
    groupRowWriteOptions(m.rows_group_row_save_error()),
  )

  const removeItem = useGroupRowDeleteMutation(
    groupRowWriteOptions(m.rows_group_row_remove_error_2()),
  )

  // Persists through the regular create/update (like the Sheet). The parent record always has
  // an _id, so there is no item auto-save anymore. Create validates every required field;
  // update accepts partial.
  const performSave = React.useCallback(async (): Promise<void> => {
    if (isUploading) return
    const payload = buildGroupRowPayload(form.getValues(), fields)
    if (itemIdRef.current) {
      await update.mutateAsync({
        tableSlug,
        rowId,
        groupSlug,
        itemId: itemIdRef.current,
        data: payload,
      })
      return
    }
    const created = await create.mutateAsync({
      tableSlug,
      rowId,
      groupSlug,
      data: payload,
    })
    itemIdRef.current = created._id
  }, [create, update, isUploading, form, fields, tableSlug, rowId, groupSlug])

  // Gate: a new card only creates when the required fields are filled (create
  // validates everything); an existing item updates partially.
  const canSaveCallback = React.useCallback((): boolean => {
    if (!isDirty) return false
    if (itemIdRef.current) return true
    return allRequiredFilled(
      buildGroupRowPayload(form.getValues(), fields),
      fields,
    )
  }, [isDirty, form, fields])

  const isDirtyCallback = React.useCallback((): boolean => {
    return isDirty
  }, [isDirty])

  const { status, lastSavedAt, triggerSave, cancelPending } = useAutoSave({
    onSave: performSave,
    isDraft: false,
    canSave: canSaveCallback,
    isDirty: isDirtyCallback,
  })

  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    triggerSaveRef.current = triggerSave
  })

  // `mutate` with `onSuccess`, not `await mutateAsync` in a `void`: the failure
  // already becomes a toast in `onError`, and the rejection was left loose.
  const handleRemove = React.useCallback(
    (close: () => void): void => {
      cancelPending()
      if (!itemIdRef.current) {
        onRemove()
        close()
        return
      }
      removeItem.mutate(
        { tableSlug, rowId, groupSlug, itemId: itemIdRef.current },
        {
          onSuccess: () => {
            onRemove()
            close()
          },
        },
      )
    },
    [cancelPending, removeItem, tableSlug, rowId, groupSlug, onRemove],
  )

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {m.rows_group_rows_inline_item({ value: (index + 1).toString() })}
          <AutoSaveStatusIndicator
            status={status}
            lastSavedAt={lastSavedAt}
          />
        </CardTitle>
        <CardAction>
          <ConfirmDialog
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={m.rows_group_rows_inline_remove_item_2({
                  value: (index + 1).toString(),
                })}
                disabled={removeItem.isPending}
              >
                {removeItem.isPending && <Spinner />}
                {!removeItem.isPending && <TrashIcon />}
              </Button>
            }
            isPending={removeItem.isPending}
            onConfirm={handleRemove}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.rows_group_rows_inline_remove_item({
                  value: (index + 1).toString(),
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.rows_group_rows_inline_item_leaves_record_does_not()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_remove()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        </CardAction>
      </CardHeader>

      <CardContent>
        <FieldGroup className="flex-row flex-wrap gap-4">
          {fields.map((field) => (
            <RowFormFieldCell
              key={field._id}
              field={field}
              control={form.control}
              options={{
                tableSlug,
                groupSlug,
                relationship: true,
              }}
            />
          ))}
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
