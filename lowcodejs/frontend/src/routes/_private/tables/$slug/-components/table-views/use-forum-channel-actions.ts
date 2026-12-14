import React from 'react'
import { toast } from 'sonner'

import { createConfirmHandle } from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import {
  useTableRowCreateMutation,
  useTableRowDeleteMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { createDialogHandle } from '#/lib/dialog-handle'
import { choice } from '#/lib/list-search'
import { readFirst, readRefIds } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import type { useRowListCache } from '../../-use-row-list-cache'
import { CHANNEL_PRIVACY_VALUES, forumChannelDefaultValues } from '../forum'
import type { ForumChannelValues } from '../forum'
import {
  buildChannelPayload,
  readChannelDescription,
  readChannelLabel,
} from '../forum/forum-channels'
import type { ForumChannelFields } from '../forum/forum-channels'
import { readGroupValue } from '../forum/forum-messages'

type UseForumChannelActionsParams = {
  readonly tableSlug: string
  readonly rows: Array<WorkspaceRowShowResponse>
  readonly channelFields: ForumChannelFields
  readonly canManageChannel: (row: WorkspaceRowShowResponse) => boolean
  readonly rowList: ReturnType<typeof useRowListCache>
  /** The write response is the whole record: it applies to the list and to the detail. */
  readonly replaceRow: (next: WorkspaceRowShowResponse) => Promise<void>
  readonly setActiveRowId: React.Dispatch<React.SetStateAction<string | null>>
  readonly setCreatedRowId: React.Dispatch<React.SetStateAction<string | null>>
}

type ForumChannelActions = {
  readonly createRow: ReturnType<typeof useTableRowCreateMutation>
  readonly updateRow: ReturnType<typeof useTableRowUpdateMutation>
  readonly addChannelHandle: ReturnType<typeof createDialogHandle>
  readonly editChannelHandle: ReturnType<typeof createDialogHandle>
  readonly editChannelDefaults: ForumChannelValues
  readonly deleteChannel: ReturnType<
    typeof useRequestedTarget<string, ConfirmHandle>
  >
  readonly onValidAddChannel: (value: ForumChannelValues) => Promise<void>
  readonly onValidEditChannel: (value: ForumChannelValues) => Promise<void>
  readonly resolveChannelLabel: (row: WorkspaceRowShowResponse) => string
  readonly handleChannelEdit: (row: WorkspaceRowShowResponse) => void
  readonly handleChannelDelete: (
    rowId: string,
    close: () => void,
  ) => Promise<void>
}

/**
 * Create, edit and delete of the forum channels: the mutations, the dialog handles
 * and the data the edit dialog opens with. Which channel is open stays with the view.
 */
function useForumChannelActions({
  tableSlug,
  rows,
  channelFields,
  canManageChannel,
  rowList,
  replaceRow,
  setActiveRowId,
  setCreatedRowId,
}: UseForumChannelActionsParams): ForumChannelActions {
  const channelField = channelFields.channel
  const channelPrivacyField = channelFields.privacy
  const channelMembersField = channelFields.members

  const { mutateAsync: deleteRow } = useTableRowDeleteMutation()

  const [editingChannelId, setEditingChannelId] = React.useState<string | null>(
    null,
  )
  const [editingChannelRow, setEditingChannelRow] =
    React.useState<WorkspaceRowShowResponse | null>(null)
  // Initial values of the channel being edited. The form lives inside the dialog,
  // which Base UI only mounts on open; what the view keeps is the data, not the form.
  const [editChannelDefaults, setEditChannelDefaults] =
    React.useState<ForumChannelValues>(forumChannelDefaultValues)
  const deleteChannel = useRequestedTarget<string, ConfirmHandle>(
    createConfirmHandle,
  )
  const [addChannelHandle] = React.useState(createDialogHandle)
  const [editChannelHandle] = React.useState(createDialogHandle)

  const updateRow = useTableRowUpdateMutation({
    async onSuccess(updatedRow) {
      await replaceRow(updatedRow)
    },
    onError() {
      toast.error(m.views_table_forum_view_error_updating_messages(), {
        description: m.views_table_forum_view_could_not_update_channel(),
      })
    },
  })

  const createRow = useTableRowCreateMutation({
    async onSuccess(newRow) {
      await rowList.setRows((prev) => [...prev, newRow])
      setCreatedRowId(newRow._id)
      setActiveRowId(newRow._id)
      toast.success(m.views_table_forum_view_channel_created(), {
        description: m.views_table_forum_view_channel_created_successfully(),
      })
    },
    onError() {
      toast.error(m.views_table_forum_view_error_creating_channel(), {
        description: m.views_table_forum_view_could_not_create_channel(),
      })
    },
  })

  async function onValidAddChannel(value: ForumChannelValues): Promise<void> {
    if (!channelField) return
    const label = value.label.trim()
    if (!label || createRow.status === 'pending') return

    await createRow.mutateAsync({
      slug: tableSlug,
      data: buildChannelPayload(value, channelFields, channelField, false),
    })
  }

  async function onValidEditChannel(value: ForumChannelValues): Promise<void> {
    if (!channelField || !editingChannelId) return
    const label = value.label.trim()
    if (!label || updateRow.status === 'pending') return
    if (!editingChannelRow || !canManageChannel(editingChannelRow)) {
      toast.warning(m.views_table_forum_view_only_creator_edit_channel())
      return
    }

    await updateRow.mutateAsync({
      slug: tableSlug,
      rowId: editingChannelId,
      data: buildChannelPayload(value, channelFields, channelField, true),
    })
    setEditingChannelId(null)
    toast.success(m.views_table_forum_view_channel_updated(), {
      description: m.views_table_forum_view_channel_updated_successfully(),
    })
  }

  const resolveChannelLabel = (row: WorkspaceRowShowResponse): string =>
    readChannelLabel(row, channelFields)
  const resolveChannelDescription = (row: WorkspaceRowShowResponse): string =>
    readChannelDescription(row, channelFields)

  const handleChannelEdit = (row: WorkspaceRowShowResponse): void => {
    if (!canManageChannel(row)) {
      toast.warning(m.views_table_forum_view_only_creator_edit_channel())
      return
    }
    const label = resolveChannelLabel(row)
    const description = resolveChannelDescription(row)
    const privacyValue = readFirst(readGroupValue(row, channelPrivacyField))
    const privacy = choice(privacyValue, CHANNEL_PRIVACY_VALUES) ?? 'publico'
    const members = readRefIds(readGroupValue(row, channelMembersField) ?? null)
    setEditChannelDefaults({ label, description, privacy, members })
    setEditingChannelId(row._id)
    setEditingChannelRow(row)
    editChannelHandle.open(null)
  }

  const handleChannelDelete = async (
    rowId: string,
    close: () => void,
  ): Promise<void> => {
    const row = rows.find((item) => item._id === rowId)
    if (!row || !canManageChannel(row)) {
      toast.warning(m.views_table_forum_view_only_creator_edit_channel())
      close()
      return
    }
    await deleteRow({ slug: tableSlug, rowId, trashFirst: true })
    // The selection stays outside the updater: a `setState` updater must be pure.
    const nextRows = rows.filter((channelRow) => channelRow._id !== rowId)
    await rowList.setRows((prev) =>
      prev.filter((channelRow) => channelRow._id !== rowId),
    )
    setActiveRowId((current) => {
      if (current !== rowId) return current
      return nextRows[0]?._id ?? null
    })
    close()
  }

  return {
    createRow,
    updateRow,
    addChannelHandle,
    editChannelHandle,
    editChannelDefaults,
    deleteChannel,
    onValidAddChannel,
    onValidEditChannel,
    resolveChannelLabel,
    handleChannelEdit,
    handleChannelDelete,
  }
}

export { useForumChannelActions }
