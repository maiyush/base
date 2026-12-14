import { createContext } from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'
import type { VisibilityKey } from '#/lib/permission'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { MIN_FIELD_COLUMN_SIZE } from '../table-views/field-columns'

export type { VisibilityKey } from '#/lib/permission'

/** The destination of a field "Editar": becomes `<Link to="/tables/$slug/field/$fieldId">`. */
export type EditFieldLink = {
  readonly params: { readonly slug: string; readonly fieldId: string }
  readonly search: { readonly group?: string }
}

export type WidthKey = 'widthInForm' | 'widthInList' | 'widthInDetail'

/**
 * Range and unit of each width. The list is in px and has the column floor: the
 * field showed "10", the column rendered 120 and the toast said "30px" without
 * anything changing. Form and detail are % of the row. The unit also goes in the
 * saved width notice, for the table and the group.
 */
export const WIDTH_RULES = {
  widthInList: { min: MIN_FIELD_COLUMN_SIZE, max: 2000, unit: 'px' },
  widthInForm: { min: 10, max: 100, unit: '%' },
  widthInDetail: { min: 10, max: 100, unit: '%' },
} as const satisfies Record<
  WidthKey,
  { min: number; max: number; unit: string }
>

export type FieldManagementActions = {
  readonly fields: Array<WorkspaceFieldShowResponse>
  // Eligible group child fields (`showInParentList`) to show in the parent table
  // management List tab. `parentListChildIds` identifies which fields
  // use `visibleInParentList` (instead of `permissions.list`) as visibility.
  readonly parentListChildFields: Array<WorkspaceFieldShowResponse>
  readonly parentListChildIds: ReadonlySet<string>
  readonly fieldOrderList: Array<string>
  readonly fieldOrderForm: Array<string>
  readonly fieldOrderFilter: Array<string>
  readonly fieldOrderDetail: Array<string>
  readonly onToggleVisibility: (
    field: WorkspaceFieldShowResponse,
    visibilityKey: VisibilityKey,
    newValue: boolean,
  ) => void
  readonly onChangeWidth: (
    field: WorkspaceFieldShowResponse,
    widthKey: WidthKey,
    newWidth: number,
  ) => void
  readonly onSaveOrder: (
    visibilityKey: VisibilityKey,
    orderedFieldIds: Array<string>,
  ) => void
  readonly onDeleteField: (field: WorkspaceFieldShowResponse) => void
  readonly onRestoreField: (field: WorkspaceFieldShowResponse) => void
  readonly editFieldLink: (fieldId: string) => EditFieldLink
  /** Permanent deletion requires REMOVE_FIELD; without it the button does not show. */
  readonly canDeleteField: boolean
  readonly togglingFieldId: string | null
  readonly changingWidthFieldId: string | null
  readonly deletingFieldId: string | null
  readonly restoringFieldId: string | null
  readonly isSavingOrder: boolean
}

const FieldManagementContext = createContext<FieldManagementActions | null>(
  null,
)

export const FieldManagementProvider = FieldManagementContext.Provider

/**
 * The shared state of the field management.
 *
 * The `consumer` goes into the message so the error says **which** subcomponent was
 * left outside the provider, instead of reporting just "missing provider" and leaving the search
 * to whoever reads the stack.
 */
export function useFieldManagement(consumer: string): FieldManagementActions {
  return useRequiredContext(
    FieldManagementContext,
    consumer,
    'FieldManagementRoot',
  )
}
