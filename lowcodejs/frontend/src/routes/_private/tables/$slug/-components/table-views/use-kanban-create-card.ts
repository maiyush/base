import React from 'react'
import { toast } from 'sonner'

import { useOpenOnRequest } from '#/hooks/use-open-on-request'
import { useTableRowCreateMutation } from '#/integrations/tanstack-query/mutations/row'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import type { FieldMap } from '#/lib/kanban-helpers'
import { toGroupItems } from '#/lib/row-read'
import type { RowValues } from '#/lib/table'
import { buildDefaultValues, buildPayload } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import type { KanbanColumns } from './kanban-board-columns'
import type { useRowListCache } from '../../-use-row-list-cache'

type UseKanbanCreateCardParams = {
  readonly tableSlug: string
  readonly fields: FieldMap
  readonly activeFields: Array<WorkspaceFieldShowResponse>
  readonly orderedListOptions: Array<WorkspaceFieldDropdownResponse>
  readonly orderFieldSlug: string | null
  readonly columns: KanbanColumns
  readonly currentUserId: string
  readonly rowList: ReturnType<typeof useRowListCache>
}

type KanbanCreateCard = {
  readonly createColumnId: string | null
  readonly createCardHandle: DialogHandle
  readonly createCardDefaultValues: RowValues
  readonly createColumnOption: WorkspaceFieldDropdownResponse | undefined
  readonly isCreating: boolean
  readonly openCreateCard: (columnId: string) => void
  readonly onValidCreate: (value: RowValues) => Promise<void>
}

/** The "new card" flow of a column: the dialog handle, its initial values and the create. */
export function useKanbanCreateCard({
  tableSlug,
  fields,
  activeFields,
  orderedListOptions,
  orderFieldSlug,
  columns,
  currentUserId,
  rowList,
}: UseKanbanCreateCardParams): KanbanCreateCard {
  const [createColumnId, setCreateColumnId] = React.useState<string | null>(
    null,
  )
  const [createCardNonce, setCreateCardNonce] = React.useState(0)
  const [createCardHandle] = React.useState(createDialogHandle)

  useOpenOnRequest({ nonce: createCardNonce }, createCardHandle)

  const openCreateCard = (columnId: string): void => {
    setCreateColumnId(columnId)
    setCreateCardNonce((value) => value + 1)
  }

  const createRow = useTableRowCreateMutation({
    async onSuccess(createdRow) {
      await rowList.setRows((prev) => [...prev, createdRow])
      toast.success(m.views_table_kanban_view_card_created(), {
        description: m.views_table_kanban_view_card_created_successfully(),
      })
      setCreateColumnId(null)
    },
    // No `onError` here on purpose: whoever reports is the dialog form,
    // which sends the 422 back to the field that caused it (`applyHTTPErrorToForm`).
    // A generic toast at this point would only add noise to the field mark.
  })

  // Initial values of the new card; the form itself lives inside the dialog,
  // which Base UI only mounts when it opens; it is what keeps the second card from starting
  // with the first one text.
  const createCardDefaultValues = buildDefaultValues(activeFields)
  if (fields.list && createColumnId) {
    createCardDefaultValues[fields.list.slug] = [createColumnId]
  }

  async function onValidCreate(value: RowValues): Promise<void> {
    if (!fields.list || !createColumnId) return
    if (createRow.status === 'pending') return

    const payload = buildPayload(value, activeFields)
    payload[fields.list.slug] = [createColumnId]

    // The new card attachments come out signed by whoever created them, with the current date.
    const attachments = fields.attachments
    if (attachments?.type === FIELD_TYPE.FIELD_GROUP) {
      const items = toGroupItems(payload[attachments.slug])
      if (items.length > 0) {
        const autor: Array<string> = []
        if (currentUserId) autor.push(currentUserId)
        payload[attachments.slug] = items.map((item) => ({
          ...item,
          autor,
          data: new Date().toISOString(),
        }))
      }
    }

    if (orderFieldSlug) {
      // A column that vanished with the dialog open: the card is not created.
      const columnRows = columns.byStatus[createColumnId]
      if (!columnRows) return
      payload[orderFieldSlug] = String(columnRows.length + 1)
    }

    await createRow.mutateAsync({
      slug: tableSlug,
      data: payload,
    })
  }

  const createColumnOption = orderedListOptions.find(
    (option) => option.id === createColumnId,
  )

  return {
    createColumnId,
    createCardHandle,
    createCardDefaultValues,
    createColumnOption,
    isCreating: createRow.status === 'pending',
    openCreateCard,
    onValidCreate,
  }
}
