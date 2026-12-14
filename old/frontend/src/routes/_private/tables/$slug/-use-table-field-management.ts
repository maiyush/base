import type { UseMutationOptions } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { useTablePermission } from '#/hooks/use-table-permission'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldDeleteMutation,
  useFieldRestoreMutation,
  useFieldUpdateMutation,
  useGroupFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import { buildFieldPayload } from '#/lib/field-payload'
import { resolveFieldOrder } from '#/lib/layout-pickers'
import {
  CONTEXT_BY_VISIBILITY_KEY,
  buildVisibilityOverride,
  isFieldShownInContext,
} from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
  WorkspaceTableUpdatePayload,
} from '@lowcodejs/shared'

import type {
  EditFieldLink,
  FieldManagementActions,
  VisibilityKey,
  WidthKey,
} from './-components/field-management'
import { WIDTH_RULES } from './-components/field-management'

/**
 * The common cycle of the management field writes: marks the field busy,
 * reloads the table and reports the error. `onSaved` runs after the refetch.
 */
function fieldWriteOptions<TPayload extends { fieldId: string }>(
  setBusyId: (fieldId: string | null) => void,
  tableSlug: string,
  errorMessage: string,
  onSaved?: (field: WorkspaceFieldShowResponse) => void,
): Omit<
  UseMutationOptions<WorkspaceFieldShowResponse, HTTPError, TPayload>,
  'mutationFn'
> {
  return {
    onMutate: ({ fieldId }): void => {
      setBusyId(fieldId)
    },
    onSuccess: async (
      response,
      _variables,
      _onMutateResult,
      { client },
    ): Promise<void> => {
      await invalidateResources(client, [['table', tableSlug]])
      onSaved?.(response)
    },
    onError: (): void => {
      toast.error(errorMessage)
    },
    onSettled: (): void => {
      setBusyId(null)
    },
  }
}

/**
 * The table PUT that saves the fields order: the whole table as it is,
 * and the caller overlays what changes (the orders, the groups).
 */
export function tableOrderPayload(
  table: WorkspaceTableShowResponse,
): WorkspaceTableUpdatePayload {
  return {
    routeSlug: table.slug,
    name: table.name,
    description: table.description,
    logo: table.logo?._id ?? null,
    style: table.style,
    fieldOrderList: table.fieldOrderList,
    fieldOrderForm: table.fieldOrderForm,
    fieldOrderFilter: table.fieldOrderFilter,
    fieldOrderDetail: table.fieldOrderDetail,
    methods: table.methods,
  }
}

/**
 * Save the order: the same on the table management and on the group one. The order lives
 * on the table: without invalidating, the list and the columns kept the old order until the
 * next refetch. `onFailed` runs before the error notice.
 */
export function useFieldOrderSave(
  onFailed?: () => void,
): ReturnType<typeof useTableUpdateMutation> {
  return useTableUpdateMutation({
    async onSuccess(_response, variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['table', variables.routeSlug]])
      toast.success(
        m.fields_use_table_field_management_order_updated_successfully(),
      )
    },
    onError: () => {
      onFailed?.()
      toast.error(
        m.fields_use_table_field_management_error_updating_field_order(),
      )
    },
  })
}

const VISIBILITY_LABELS: Record<VisibilityKey, () => string> = {
  showInList: m.fields_visibility_context_list,
  showInFilter: m.fields_visibility_context_filter,
  showInForm: m.fields_visibility_context_form,
  showInDetail: m.fields_visibility_context_detail,
}

type OrderKey =
  'fieldOrderList' | 'fieldOrderForm' | 'fieldOrderFilter' | 'fieldOrderDetail'

const ORDER_FIELD_KEY_BY_VISIBILITY: Record<VisibilityKey, OrderKey> = {
  showInList: 'fieldOrderList',
  showInForm: 'fieldOrderForm',
  showInFilter: 'fieldOrderFilter',
  showInDetail: 'fieldOrderDetail',
}

/**
 * Permanently delete and restore a field: the same on the table management and on the group
 * one, with the in-progress id so the button shows the pending state.
 */
export function useFieldTrashActions(): {
  deleteMutation: ReturnType<typeof useFieldDeleteMutation>
  restoreMutation: ReturnType<typeof useFieldRestoreMutation>
  deletingFieldId: string | null
  restoringFieldId: string | null
} {
  const [deletingFieldId, setDeletingFieldId] = useState<string | null>(null)
  const [restoringFieldId, setRestoringFieldId] = useState<string | null>(null)

  const deleteMutation = useFieldDeleteMutation({
    onMutate: ({ fieldId }) => {
      setDeletingFieldId(fieldId)
    },
    onSuccess: async (_data, _variables, _onMutateResult, { client }) => {
      await invalidateResources(client, [['tables']])

      toast.success(
        m.fields_use_table_field_management_field_permanently_deleted(),
      )
    },
    onError: () => {
      toast.error(m.fields_use_table_field_management_error_deleting_field(), {
        description:
          m.fields_use_table_field_management_could_not_permanently_delete_field(),
      })
    },
    onSettled: () => {
      setDeletingFieldId(null)
    },
  })

  const restoreMutation = useFieldRestoreMutation({
    onMutate: ({ fieldId }) => {
      setRestoringFieldId(fieldId)
    },
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['tables']])

      toast.success(m.fields_use_table_field_management_field_restored(), {
        description:
          m.fields_use_table_field_management_field_restored_trash_successfully(),
      })
    },
    onError: () => {
      toast.error(m.fields_use_table_field_management_error_restoring_field(), {
        description:
          m.fields_use_table_field_management_could_not_restore_field_trash(),
      })
    },
    onSettled: () => {
      setRestoringFieldId(null)
    },
  })

  return { deleteMutation, restoreMutation, deletingFieldId, restoringFieldId }
}

export function useTableFieldManagement(
  table: WorkspaceTableShowResponse | undefined,
): FieldManagementActions {
  const [togglingFieldId, setTogglingFieldId] = useState<string | null>(null)
  const [changingWidthFieldId, setChangingWidthFieldId] = useState<
    string | null
  >(null)
  const { deleteMutation, restoreMutation, deletingFieldId, restoringFieldId } =
    useFieldTrashActions()
  const canDeleteField = useTablePermission(table).can('REMOVE_FIELD')

  const tableSlug = table?.slug ?? ''
  const fields = table?.fields ?? []

  // Index child field -> owner group slug, and list of children eligible to
  // show on the List tab (config `showInParentList`). The column visibility
  // on the main list is `visibleInParentList`, toggled here through the group
  // endpoint (`/tables/:slug/groups/:groupSlug/fields/:id`).
  //
  // Memoized because this hook return becomes a Context value: without it
  // each owner render rebuilds the indexes, the object comes out new and every
  // FieldManagement consumer re-renders along (compound-pattern, rule 4).
  function computeParentGroupSlugByChildId(): {
    parentGroupSlugByChildId: Map<string, string>
    parentListChildFields: Array<WorkspaceFieldShowResponse>
    parentListChildIds: Set<string>
  } {
    const slugByChildId = new Map<string, string>()
    const childFields: Array<WorkspaceFieldShowResponse> = []

    for (const group of table?.groups ?? []) {
      for (const childField of group.fields ?? []) {
        slugByChildId.set(childField._id, group.slug)
        if (childField.showInParentList && !childField.trashed) {
          childFields.push(childField)
        }
      }
    }

    return {
      parentGroupSlugByChildId: slugByChildId,
      parentListChildFields: childFields,
      parentListChildIds: new Set(childFields.map((f) => f._id)),
    }
  }
  const {
    parentGroupSlugByChildId,
    parentListChildFields,
    parentListChildIds,
  } = computeParentGroupSlugByChildId()

  // Orders saved in this sheet session that the cached `table` may not have
  // yet (the refetch arrives later). The PUT sends the four orders: without this,
  // saving Detalhes right after Formulario rewrote the old Formulario
  // order and it looked like "it did not save".
  const savedOrders = useRef<Partial<Record<OrderKey, Array<string>>>>({})

  const updateTable = useFieldOrderSave(() => {
    savedOrders.current = {}
  })

  /**
   * The four field write paths, all through the contract. What changes the
   * success message — which visibility key, which width key —
   * belongs to the screen and travels in the `onSuccess` of each `.mutate()`, not in the payload: the
   * contract carries no UI vocabulary.
   */
  const toggleVisibilityMutation = useFieldUpdateMutation(
    fieldWriteOptions(
      setTogglingFieldId,
      tableSlug,
      m.feedback_use_table_field_management_error_updating_field_visibility(),
    ),
  )

  const changeWidthMutation = useFieldUpdateMutation(
    fieldWriteOptions(
      setChangingWidthFieldId,
      tableSlug,
      m.feedback_use_table_field_management_error_updating_field_width(),
    ),
  )

  // A group child field has its own endpoint (`/groups/:slug/fields/:id`), not
  // the delete `?group=`. It is not a pretty symmetry, it is what the API exposes.
  const toggleParentListMutation = useGroupFieldUpdateMutation(
    fieldWriteOptions(
      setTogglingFieldId,
      tableSlug,
      m.feedback_use_table_field_management_error_updating_field_visibility(),
    ),
  )

  const changeParentListWidthMutation = useGroupFieldUpdateMutation(
    fieldWriteOptions(
      setChangingWidthFieldId,
      tableSlug,
      m.feedback_use_table_field_management_error_updating_field_width(),
      (response) => {
        toast.success(
          m.fields_use_table_field_management_width_updated_px({
            widthInList: String(response.widthInList),
          }),
        )
      },
    ),
  )

  const onToggleVisibility = (
    field: WorkspaceFieldShowResponse,
    visibilityKey: VisibilityKey,
    newValue: boolean,
  ): void => {
    if (visibilityKey === 'showInList' && parentListChildIds.has(field._id)) {
      toggleParentListMutation.mutate(
        {
          tableSlug,
          groupSlug: parentGroupSlugByChildId.get(field._id) ?? '',
          fieldId: field._id,
          data: buildFieldPayload(field, { visibleInParentList: newValue }),
        },
        {
          onSuccess: () => {
            if (newValue)
              toast.success(
                m.fields_use_table_field_management_field_visible_list(),
              )
            if (!newValue)
              toast.success(
                m.fields_use_table_field_management_field_hidden_list(),
              )
          },
        },
      )
      return
    }

    toggleVisibilityMutation.mutate(
      {
        slug: tableSlug,
        fieldId: field._id,
        body: buildFieldPayload(
          field,
          buildVisibilityOverride(field, visibilityKey, newValue),
        ),
      },
      {
        onSuccess: (response) => {
          const label = VISIBILITY_LABELS[visibilityKey]()
          const context = CONTEXT_BY_VISIBILITY_KEY[visibilityKey]
          let shown = Boolean(response.showInFilter)
          if (context) shown = isFieldShownInContext(response, context)
          if (shown)
            toast.success(
              m.fields_use_table_field_management_field_visible({ label }),
            )
          if (!shown)
            toast.success(
              m.fields_use_table_field_management_field_hidden({ label }),
            )
        },
      },
    )
  }

  const onChangeWidth = (
    field: WorkspaceFieldShowResponse,
    widthKey: WidthKey,
    newWidth: number,
  ): void => {
    if (widthKey === 'widthInList' && parentListChildIds.has(field._id)) {
      changeParentListWidthMutation.mutate({
        tableSlug,
        groupSlug: parentGroupSlugByChildId.get(field._id) ?? '',
        fieldId: field._id,
        data: buildFieldPayload(field, { widthInList: newWidth }),
      })
      return
    }

    changeWidthMutation.mutate(
      {
        slug: tableSlug,
        fieldId: field._id,
        body: buildFieldPayload(field, { [widthKey]: newWidth }),
      },
      {
        onSuccess: (response) => {
          toast.success(
            m.fields_use_table_field_management_width_updated({
              value: String(response[widthKey]),
              unit: WIDTH_RULES[widthKey].unit,
            }),
          )
        },
      },
    )
  }

  const onSaveOrder = (
    visibilityKey: VisibilityKey,
    orderedFieldIds: Array<string>,
  ): void => {
    if (!table) return

    const orderKey = ORDER_FIELD_KEY_BY_VISIBILITY[visibilityKey]
    savedOrders.current = {
      ...savedOrders.current,
      [orderKey]: orderedFieldIds,
    }
    updateTable.mutate({
      ...tableOrderPayload(table),
      ...savedOrders.current,
    })
  }

  const onDeleteField = (field: WorkspaceFieldShowResponse): void => {
    deleteMutation.mutate({ slug: tableSlug, fieldId: field._id })
  }

  const onRestoreField = (field: WorkspaceFieldShowResponse): void => {
    restoreMutation.mutate({ slug: tableSlug, fieldId: field._id })
  }

  const editFieldLink = (fieldId: string): EditFieldLink => {
    let search: { group?: string } = {}
    const groupSlug = parentGroupSlugByChildId.get(fieldId)
    if (groupSlug && parentListChildIds.has(fieldId)) {
      search = { group: groupSlug }
    }
    return { params: { slug: tableSlug, fieldId }, search }
  }

  function computeDetailOrder(): Array<string> {
    if (!table) return []
    return resolveFieldOrder(table, 'detail')
  }
  const detailOrder = computeDetailOrder()

  return {
    fields,
    parentListChildFields,
    parentListChildIds,
    fieldOrderList: table?.fieldOrderList ?? [],
    fieldOrderForm: table?.fieldOrderForm ?? [],
    fieldOrderFilter: table?.fieldOrderFilter ?? [],
    // Without its own order, Detalhes follows the Formulario one -- that is how the record
    // detail screen sorts (`resolveFieldOrder`). Showing here the
    // creation order made the sheet and the detail diverge.
    fieldOrderDetail: detailOrder,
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
