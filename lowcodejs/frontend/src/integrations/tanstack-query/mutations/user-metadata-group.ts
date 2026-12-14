import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type {
  AdministratorUserMetadataFieldCreateValidator,
  AdministratorUserMetadataFieldUpdatePayload,
  AdministratorUserMetadataGroupCreatePayload,
  AdministratorUserMetadataGroupFieldDeletePayload,
  AdministratorUserMetadataGroupReorderPayload,
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserMetadataGroupUpdatePayload,
  Merge,
  z,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { HTTPError } from '../http'
import {
  useIdRouteMutation,
  useJsonMutation,
  useUpdateByIdMutation,
} from './_shared'
import type { IdPayload, MutationProps } from './_shared'

/**
 * The field create as the client sends it: the route id plus the body before
 * the server fills its defaults (`format`, `dropdown`, `category`).
 */
export type UserMetadataFieldCreateInput = Merge<
  z.infer<typeof AdministratorUserMetadataFieldCreateValidator>['params'],
  z.input<typeof AdministratorUserMetadataFieldCreateValidator>['body']
>

// -------------------------------------------------------------------------
// use-user-metadata-group-create
// -------------------------------------------------------------------------

export function useUserMetadataGroupCreateMutation(
  options?: MutationProps<
    AdministratorUserMetadataGroupShowResponse,
    AdministratorUserMetadataGroupCreatePayload
  >,
): UseMutationResult<
  AdministratorUserMetadataGroupShowResponse,
  HTTPError,
  AdministratorUserMetadataGroupCreatePayload
> {
  return useJsonMutation('/user-metadata-groups', 'POST', options)
}

// -------------------------------------------------------------------------
// use-user-metadata-group-update
// -------------------------------------------------------------------------

export function useUserMetadataGroupUpdateMutation(
  options?: MutationProps<
    AdministratorUserMetadataGroupShowResponse,
    AdministratorUserMetadataGroupUpdatePayload
  >,
): UseMutationResult<
  AdministratorUserMetadataGroupShowResponse,
  HTTPError,
  AdministratorUserMetadataGroupUpdatePayload
> {
  return useUpdateByIdMutation('/user-metadata-groups', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-user-metadata-group-delete
// -------------------------------------------------------------------------

export function useUserMetadataGroupDeleteMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/user-metadata-groups', 'DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-user-metadata-group-reorder
// -------------------------------------------------------------------------

export function useUserMetadataGroupReorderMutation(
  options?: MutationProps<null, AdministratorUserMetadataGroupReorderPayload>,
): UseMutationResult<
  null,
  HTTPError,
  AdministratorUserMetadataGroupReorderPayload
> {
  return useJsonMutation('/user-metadata-groups/reorder', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-user-metadata-field-create
// -------------------------------------------------------------------------

export function useUserMetadataFieldCreateMutation(
  options?: MutationProps<
    AdministratorUserMetadataGroupShowResponse,
    UserMetadataFieldCreateInput
  >,
): UseMutationResult<
  AdministratorUserMetadataGroupShowResponse,
  HTTPError,
  UserMetadataFieldCreateInput
> {
  return useMutation<
    AdministratorUserMetadataGroupShowResponse,
    HTTPError,
    UserMetadataFieldCreateInput
  >({
    ...options,
    mutationFn: function ({ _id, ...body }) {
      return request<AdministratorUserMetadataGroupShowResponse>(
        apiPath`/user-metadata-groups/${_id}/fields`,
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-user-metadata-field-update
// -------------------------------------------------------------------------

export function useUserMetadataFieldUpdateMutation(
  options?: MutationProps<
    AdministratorUserMetadataGroupShowResponse,
    AdministratorUserMetadataFieldUpdatePayload
  >,
): UseMutationResult<
  AdministratorUserMetadataGroupShowResponse,
  HTTPError,
  AdministratorUserMetadataFieldUpdatePayload
> {
  return useMutation<
    AdministratorUserMetadataGroupShowResponse,
    HTTPError,
    AdministratorUserMetadataFieldUpdatePayload
  >({
    ...options,
    mutationFn: function ({ _id, slug, ...body }) {
      return request<AdministratorUserMetadataGroupShowResponse>(
        apiPath`/user-metadata-groups/${_id}/fields/${slug}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-user-metadata-field-delete
// -------------------------------------------------------------------------

export function useUserMetadataFieldDeleteMutation(
  options?: MutationProps<
    AdministratorUserMetadataGroupShowResponse,
    AdministratorUserMetadataGroupFieldDeletePayload
  >,
): UseMutationResult<
  AdministratorUserMetadataGroupShowResponse,
  HTTPError,
  AdministratorUserMetadataGroupFieldDeletePayload
> {
  return useMutation<
    AdministratorUserMetadataGroupShowResponse,
    HTTPError,
    AdministratorUserMetadataGroupFieldDeletePayload
  >({
    ...options,
    mutationFn: function ({ _id, slug }) {
      return request<AdministratorUserMetadataGroupShowResponse>(
        apiPath`/user-metadata-groups/${_id}/fields/${slug}`,
        { method: 'DELETE' },
      )
    },
  })
}
