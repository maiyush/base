import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { search } from '#/lib/list-search'
import type {
  CategoryPermissions,
  JsonObject,
  Merge,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-field-create
// -------------------------------------------------------------------------

type FieldCreatePayload = Merge<
  Partial<WorkspaceFieldShowResponse>,
  {
    group?: { slug: string } | string | null
  }
>

type UseFieldCreateProps = Merge<
  MutationProps<WorkspaceFieldShowResponse, FieldCreatePayload>,
  { slug: string }
>

export function useFieldCreateMutation(
  options: UseFieldCreateProps,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  FieldCreatePayload
> {
  const { slug, ...mutationOptions } = options
  return useMutation<WorkspaceFieldShowResponse, HTTPError, FieldCreatePayload>(
    {
      ...mutationOptions,
      mutationFn: async (payload: FieldCreatePayload) => {
        return request<WorkspaceFieldShowResponse>(
          apiPath`/tables/${slug}/fields`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        )
      },
    },
  )
}

// -------------------------------------------------------------------------
// use-group-field-create
// -------------------------------------------------------------------------

type GroupFieldCreatePayload = {
  tableSlug: string
  groupSlug: string
  data: Partial<WorkspaceFieldShowResponse>
}

type UseGroupFieldCreateProps = MutationProps<
  WorkspaceFieldShowResponse,
  GroupFieldCreatePayload
>

export function useGroupFieldCreateMutation(
  options?: UseGroupFieldCreateProps,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  GroupFieldCreatePayload
> {
  return useMutation<
    WorkspaceFieldShowResponse,
    HTTPError,
    GroupFieldCreatePayload
  >({
    ...options,
    mutationFn: async (payload) => {
      const route = apiPath`/tables/${payload.tableSlug}/groups/${payload.groupSlug}/fields`
      return request<WorkspaceFieldShowResponse>(route, {
        method: 'POST',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-group-field-update
// -------------------------------------------------------------------------

/** The field PUT body, with the trash state the type does not have. */
export type FieldUpdateBody = Merge<
  Partial<WorkspaceFieldShowResponse>,
  { trashed?: boolean }
>

type GroupFieldUpdatePayload = {
  tableSlug: string
  groupSlug: string
  fieldId: string
  data: FieldUpdateBody
}

type UseGroupFieldUpdateProps = MutationProps<
  WorkspaceFieldShowResponse,
  GroupFieldUpdatePayload
>

export function useGroupFieldUpdateMutation(
  options?: UseGroupFieldUpdateProps,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  GroupFieldUpdatePayload
> {
  return useMutation<
    WorkspaceFieldShowResponse,
    HTTPError,
    GroupFieldUpdatePayload
  >({
    ...options,
    mutationFn: async (payload) => {
      const route = apiPath`/tables/${payload.tableSlug}/groups/${payload.groupSlug}/fields/${payload.fieldId}`
      return request<WorkspaceFieldShowResponse>(route, {
        method: 'PUT',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-field-update / -trash / -restore / -delete
// -------------------------------------------------------------------------

/**
 * The body comes ready from the caller: the four paths that hit this endpoint
 * (visibility, width, grouping in the list and grouping width) change
 * different keys of the same field, and the screen knows which one to change.
 */
type FieldUpdatePayload = {
  slug: string
  fieldId: string
  body: FieldUpdateBody
}

export function useFieldUpdateMutation(
  options?: MutationProps<WorkspaceFieldShowResponse, FieldUpdatePayload>,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  FieldUpdatePayload
> {
  return useMutation<WorkspaceFieldShowResponse, HTTPError, FieldUpdatePayload>(
    {
      ...options,
      mutationFn: function ({ slug, fieldId, body }) {
        // A field inside a group has its own path: `useGroupFieldUpdateMutation`.
        return request<WorkspaceFieldShowResponse>(
          apiPath`/tables/${slug}/fields/${fieldId}`,
          {
            method: 'PUT',
            body: JSON.stringify(body),
          },
        )
      },
    },
  )
}

type FieldActionPayload = {
  slug: string
  fieldId: string
  groupSlug?: string
}

export function useFieldTrashMutation(
  options?: MutationProps<void, FieldActionPayload>,
): UseMutationResult<void, HTTPError, FieldActionPayload> {
  return useMutation<void, HTTPError, FieldActionPayload>({
    ...options,
    mutationFn: async function ({ slug, fieldId }) {
      await request<unknown>(
        apiPath`/tables/${slug}/fields/${fieldId}/archive`,
        {
          method: 'PATCH',
        },
      )
    },
  })
}

/**
 * Restoring a group field has its own path ('/groups/:slug/fields/...'),
 * while delete uses the same endpoint with `?group=`. Not pretty
 * symmetry, but it is what the API exposes.
 */
export function useFieldRestoreMutation(
  options?: MutationProps<WorkspaceFieldShowResponse, FieldActionPayload>,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  FieldActionPayload
> {
  return useMutation<WorkspaceFieldShowResponse, HTTPError, FieldActionPayload>(
    {
      ...options,
      mutationFn: function ({ slug, fieldId, groupSlug }) {
        let route = apiPath`/tables/${slug}/fields/${fieldId}/unarchive`

        if (groupSlug) {
          route = apiPath`/tables/${slug}/groups/${groupSlug}/fields/${fieldId}/unarchive`
        }

        return request<WorkspaceFieldShowResponse>(route, { method: 'PATCH' })
      },
    },
  )
}

export function useFieldDeleteMutation(
  options?: MutationProps<void, FieldActionPayload>,
): UseMutationResult<void, HTTPError, FieldActionPayload> {
  return useMutation<void, HTTPError, FieldActionPayload>({
    ...options,
    mutationFn: async function ({ slug, fieldId, groupSlug }) {
      await request<void>(
        apiPath`/tables/${slug}/fields/${fieldId}`.concat(
          search({ group: groupSlug }),
        ),
        { method: 'DELETE' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-field-category-create / -delete
// -------------------------------------------------------------------------

type FieldCategoryCreatePayload = {
  slug: string
  fieldId: string
  label: string
  parentId: string | null
}

type FieldCategoryCreateResult = {
  field: WorkspaceFieldShowResponse
  id: string
}

export function useFieldCategoryCreateMutation(
  options?: MutationProps<
    FieldCategoryCreateResult,
    FieldCategoryCreatePayload
  >,
): UseMutationResult<
  FieldCategoryCreateResult,
  HTTPError,
  FieldCategoryCreatePayload
> {
  return useMutation<
    FieldCategoryCreateResult,
    HTTPError,
    FieldCategoryCreatePayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, label, parentId }) {
      return request<FieldCategoryCreateResult>(
        apiPath`/tables/${slug}/fields/${fieldId}/category`,
        { method: 'POST', body: JSON.stringify({ label, parentId }) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-field-dropdown-option-create
// -------------------------------------------------------------------------

type FieldDropdownOptionCreatePayload = {
  slug: string
  fieldId: string
  id: string
  label: string
  color: string | null
}

type FieldDropdownOptionCreateResult = {
  field: WorkspaceFieldShowResponse
  option: WorkspaceFieldDropdownResponse
}

/**
 * Custom dropdown option created by whoever fills in the record. Own route,
 * with the right to write rows: the PUT of the whole field required
 * UPDATE_FIELD and rewrote the field config with the screen's copy.
 */
export function useFieldDropdownOptionCreateMutation(
  options?: MutationProps<
    FieldDropdownOptionCreateResult,
    FieldDropdownOptionCreatePayload
  >,
): UseMutationResult<
  FieldDropdownOptionCreateResult,
  HTTPError,
  FieldDropdownOptionCreatePayload
> {
  return useMutation<
    FieldDropdownOptionCreateResult,
    HTTPError,
    FieldDropdownOptionCreatePayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, id, label, color }) {
      return request<FieldDropdownOptionCreateResult>(
        apiPath`/tables/${slug}/fields/${fieldId}/dropdown-option`,
        { method: 'POST', body: JSON.stringify({ id, label, color }) },
      )
    },
  })
}

type FieldCategoryDeletePayload = {
  slug: string
  fieldId: string
  categoryId: string
}

/** Deleting a section takes along the rows that referenced it: `removedIds`. */
type FieldCategoryDeleteResult = {
  field: WorkspaceFieldShowResponse
  removedIds: Array<string>
}

export function useFieldCategoryDeleteMutation(
  options?: MutationProps<
    FieldCategoryDeleteResult,
    FieldCategoryDeletePayload
  >,
): UseMutationResult<
  FieldCategoryDeleteResult,
  HTTPError,
  FieldCategoryDeletePayload
> {
  return useMutation<
    FieldCategoryDeleteResult,
    HTTPError,
    FieldCategoryDeletePayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, categoryId }) {
      return request<FieldCategoryDeleteResult>(
        apiPath`/tables/${slug}/fields/${fieldId}/category/${categoryId}`,
        { method: 'DELETE' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-field-category-edit / use-field-category-copy — the folders of the
// Documents style: rename, move (cut and paste, drag) and copy and paste
// -------------------------------------------------------------------------

type FieldCategoryEditPayload = {
  slug: string
  fieldId: string
  categoryId: string
  label?: string
  /** `null` is the root; absent keeps the parent. */
  parentId?: string | null
  index?: number
}

export function useFieldCategoryEditMutation(
  options?: MutationProps<
    { field: WorkspaceFieldShowResponse },
    FieldCategoryEditPayload
  >,
): UseMutationResult<
  { field: WorkspaceFieldShowResponse },
  HTTPError,
  FieldCategoryEditPayload
> {
  return useMutation<
    { field: WorkspaceFieldShowResponse },
    HTTPError,
    FieldCategoryEditPayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, categoryId, ...body }) {
      return request<{ field: WorkspaceFieldShowResponse }>(
        apiPath`/tables/${slug}/fields/${fieldId}/category/${categoryId}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      )
    },
  })
}

type FieldCategoryPermissionsPayload = {
  slug: string
  fieldId: string
  categoryId: string
  permissions: CategoryPermissions
}

export function useFieldCategoryPermissionsMutation(
  options?: MutationProps<
    { field: WorkspaceFieldShowResponse },
    FieldCategoryPermissionsPayload
  >,
): UseMutationResult<
  { field: WorkspaceFieldShowResponse },
  HTTPError,
  FieldCategoryPermissionsPayload
> {
  return useMutation<
    { field: WorkspaceFieldShowResponse },
    HTTPError,
    FieldCategoryPermissionsPayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, categoryId, permissions }) {
      return request<{ field: WorkspaceFieldShowResponse }>(
        apiPath`/tables/${slug}/fields/${fieldId}/category/${categoryId}/permissions`,
        { method: 'PUT', body: JSON.stringify(permissions) },
      )
    },
  })
}

type FieldCategoryCopyPayload = {
  slug: string
  fieldId: string
  categoryId: string
  parentId: string | null
}

type FieldCategoryCopyResult = {
  field: WorkspaceFieldShowResponse
  node: { id: string }
}

export function useFieldCategoryCopyMutation(
  options?: MutationProps<FieldCategoryCopyResult, FieldCategoryCopyPayload>,
): UseMutationResult<
  FieldCategoryCopyResult,
  HTTPError,
  FieldCategoryCopyPayload
> {
  return useMutation<
    FieldCategoryCopyResult,
    HTTPError,
    FieldCategoryCopyPayload
  >({
    ...options,
    mutationFn: function ({ slug, fieldId, categoryId, parentId }) {
      return request<FieldCategoryCopyResult>(
        apiPath`/tables/${slug}/fields/${fieldId}/category/${categoryId}/copy`,
        { method: 'POST', body: JSON.stringify({ parentId }) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-field-create-raw: the field POST with a ready body
// -------------------------------------------------------------------------

/**
 * Sibling of `useFieldCreateMutation`, which carries the `slug` in the hook option.
 * Here the slug travels in the payload, for whoever creates a field outside a field
 * form; the kanban creating the status column, for example.
 */
type FieldCreateRawPayload = { slug: string; body: JsonObject }

export function useFieldCreateRawMutation(
  options?: MutationProps<WorkspaceFieldShowResponse, FieldCreateRawPayload>,
): UseMutationResult<
  WorkspaceFieldShowResponse,
  HTTPError,
  FieldCreateRawPayload
> {
  return useMutation<
    WorkspaceFieldShowResponse,
    HTTPError,
    FieldCreateRawPayload
  >({
    ...options,
    mutationFn: function ({ slug, body }) {
      return request<WorkspaceFieldShowResponse>(
        apiPath`/tables/${slug}/fields`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      )
    },
  })
}
