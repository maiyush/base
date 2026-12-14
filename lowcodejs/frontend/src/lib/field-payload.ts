import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

/**
 * The field PUT asks for the whole field: what does not change stays as it is, and the
 * `overrides` swap only what the action changes. Serves the table field and the group
 * one.
 */
export function buildFieldPayload(
  field: WorkspaceFieldShowResponse,
  overrides: Partial<WorkspaceFieldShowResponse>,
): Partial<WorkspaceFieldShowResponse> {
  const hasDropdown = (field.dropdown?.length ?? 0) > 0
  const hasCategory = (field.category?.length ?? 0) > 0
  let group: WorkspaceFieldShowResponse['group'] = null
  if (field.group) {
    group = { _id: field.group._id, slug: field.group.slug }
  }

  let dropdown: WorkspaceFieldShowResponse['dropdown'] = []
  if (hasDropdown) dropdown = field.dropdown

  let category: WorkspaceFieldShowResponse['category'] = []
  if (hasCategory) category = field.category

  // A single guard on the source link: inside the block it is already non-null.
  const source = field.relationship
  let relationship: WorkspaceFieldShowResponse['relationship'] = null
  if (source) {
    relationship = {
      table: {
        _id: source.table._id,
        slug: source.table.slug,
      },
      field: {
        _id: source.field._id,
        slug: source.field.slug,
      },
      order: source.order,
      relationshipId: source.relationshipId ?? null,
      side: source.side ?? null,
      formMode: source.formMode,
      visible: source.visible,
      onDelete: source.onDelete,
      mirror: source.mirror,
      max: source.max ?? null,
    }
  }

  return {
    name: field.name,
    type: field.type,
    required: field.required,
    multiple: field.multiple,
    showInFilter: field.showInFilter,
    permissions: field.permissions ?? null,
    widthInForm: field.widthInForm,
    widthInList: field.widthInList,
    widthInDetail: field.widthInDetail,
    format: field.format ?? null,
    defaultValue: field.defaultValue ?? null,
    dropdown,
    relationship,
    group,
    category,
    trashed: field.trashed,
    trashedAt: field.trashedAt ?? null,
    ...overrides,
  }
}
