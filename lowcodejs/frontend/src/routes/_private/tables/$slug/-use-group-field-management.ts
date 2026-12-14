import { useState } from 'react'
import { toast } from 'sonner'

import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useGroupFieldUpdateMutation } from '#/integrations/tanstack-query/mutations/field'
import { buildFieldPayload } from '#/lib/field-payload'
import { buildVisibilityOverride } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { WIDTH_RULES } from './-components/field-management'
import type {
  EditFieldLink,
  FieldManagementActions,
  VisibilityKey,
  WidthKey,
} from './-components/field-management'
import {
  tableOrderPayload,
  useFieldOrderSave,
  useFieldTrashActions,
} from './-use-table-field-management'

// Management INSIDE a group does not inject child fields nor orders of the
// parent table: the empty lists are constants, and the Context value does not change
// identity on every render.
const NO_CHILD_FIELDS: Array<WorkspaceFieldShowResponse> = []
const NO_CHILD_IDS: ReadonlySet<string> = new Set<string>()
const NO_ORDER: Array<string> = []

function buildGroupFieldPayload(
  field: WorkspaceFieldShowResponse,
  groupSlug: string,
  groupId: string | undefined,
  overrides: Partial<WorkspaceFieldShowResponse>,
): Partial<WorkspaceFieldShowResponse> {
  const groupEntry: { slug: string; _id?: string } = { slug: groupSlug }
  if (groupId) {
    groupEntry._id = groupId
  }

  return buildFieldPayload(field, {
    widthInForm: field.widthInForm ?? null,
    widthInList: field.widthInList ?? null,
    widthInDetail: field.widthInDetail ?? null,
    group: groupEntry,
    ...overrides,
  })
}

export function useGroupFieldManagement(
  table: WorkspaceTableShowResponse | undefined,
  groupSlug: string,
): FieldManagementActions {
  const [togglingFieldId, setTogglingFieldId] = useState<string | null>(null)
  const [changingWidthFieldId, setChangingWidthFieldId] = useState<
    string | null
  >(null)
  const { deleteMutation, restoreMutation, deletingFieldId, restoringFieldId } =
    useFieldTrashActions()
  const canDeleteField = useTablePermission(table).can('REMOVE_FIELD')
  const [pendingWidthKey, setPendingWidthKey] = useState<WidthKey | null>(null)

  const tableSlug = table?.slug ?? ''
  // Memoized because this hook return becomes a Context value: a new
  // object on every render re-renders every FieldManagement consumer
  // (compound-pattern, rule 4).
  const targetGroup = (table?.groups ?? []).find((g) => g.slug === groupSlug)
  const fields = targetGroup?.fields ?? []

  const updateTable = useFieldOrderSave()

  const groupFieldUpdate = useGroupFieldUpdateMutation({
    async onSuccess(response, variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['table', variables.tableSlug]])
      if (pendingWidthKey) {
        const widthValue = response[pendingWidthKey] ?? 'N/A'
        toast.success(
          m.fields_use_group_field_management_width_updated({
            widthValue,
            unit: WIDTH_RULES[pendingWidthKey].unit,
          }),
        )
      } else if (togglingFieldId) {
        // The visibility key does not reach here: the notice is generic.
        toast.success(
          m.fields_use_group_field_management_field_updated_successfully(),
        )
      }
      setTogglingFieldId(null)
      setChangingWidthFieldId(null)
      setPendingWidthKey(null)
    },
    onError: () => {
      toast.error(
        m.fields_use_group_field_management_error_updating_group_field(),
      )
      setTogglingFieldId(null)
      setChangingWidthFieldId(null)
      setPendingWidthKey(null)
    },
  })

  const onToggleVisibility = (
    field: WorkspaceFieldShowResponse,
    visibilityKey: VisibilityKey,
    newValue: boolean,
  ): void => {
    setTogglingFieldId(field._id)
    setPendingWidthKey(null)
    groupFieldUpdate.mutate({
      tableSlug,
      groupSlug,
      fieldId: field._id,
      data: buildGroupFieldPayload(
        field,
        groupSlug,
        targetGroup?._id,
        buildVisibilityOverride(field, visibilityKey, newValue),
      ),
    })
  }

  const onChangeWidth = (
    field: WorkspaceFieldShowResponse,
    widthKey: WidthKey,
    newWidth: number,
  ): void => {
    setChangingWidthFieldId(field._id)
    setPendingWidthKey(widthKey)
    groupFieldUpdate.mutate({
      tableSlug,
      groupSlug,
      fieldId: field._id,
      data: buildGroupFieldPayload(field, groupSlug, targetGroup?._id, {
        [widthKey]: newWidth,
      }),
    })
  }

  const onSaveOrder = (
    _visibilityKey: VisibilityKey,
    orderedFieldIds: Array<string>,
  ): void => {
    if (!table) return

    const updatedGroups = table.groups.map((g) => {
      if (g.slug === groupSlug) {
        const trashedFields = g.fields.filter((f) => f.trashed)
        const orderedFields = orderedFieldIds.map((id) => ({ _id: id }))
        const trashedFieldRefs = trashedFields.map((f) => ({ _id: f._id }))
        return {
          ...g,
          fields: [...orderedFields, ...trashedFieldRefs],
        }
      }
      return g
    })

    updateTable.mutate({
      ...tableOrderPayload(table),
      groups: updatedGroups,
    })
  }

  const onDeleteField = (field: WorkspaceFieldShowResponse): void => {
    deleteMutation.mutate({ slug: tableSlug, fieldId: field._id, groupSlug })
  }

  const onRestoreField = (field: WorkspaceFieldShowResponse): void => {
    restoreMutation.mutate({
      slug: tableSlug,
      fieldId: field._id,
      groupSlug,
    })
  }

  const editFieldLink = (fieldId: string): EditFieldLink => ({
    params: { slug: tableSlug, fieldId },
    search: { group: groupSlug },
  })

  return {
    fields,
    parentListChildFields: NO_CHILD_FIELDS,
    parentListChildIds: NO_CHILD_IDS,
    fieldOrderList: NO_ORDER,
    fieldOrderForm: NO_ORDER,
    fieldOrderFilter: NO_ORDER,
    fieldOrderDetail: NO_ORDER,
    onToggleVisibility,
    onChangeWidth,
    onSaveOrder,
    onDeleteField,
    onRestoreField,
    editFieldLink,
    canDeleteField,
    togglingFieldId,
    changingWidthFieldId,
    deletingFieldId,
    restoringFieldId,
    isSavingOrder: updateTable.isPending,
  }
}
