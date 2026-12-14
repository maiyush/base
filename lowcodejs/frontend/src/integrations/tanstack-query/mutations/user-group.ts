import type { UseMutationResult } from '@tanstack/react-query'

import type {
  AdministratorUserGroupCreatePayload,
  AdministratorUserGroupShowResponse,
  AdministratorUserGroupUpdatePayload,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import {
  useEmptyTrashMutation,
  useIdRouteMutation,
  useJsonMutation,
  useUpdateByIdMutation,
} from './_shared'
import type {
  DeletedResult,
  IdPayload,
  IdsPayload,
  ModifiedResult,
  MutationProps,
} from './_shared'

// -------------------------------------------------------------------------
// use-group-bulk-delete
// -------------------------------------------------------------------------

export function useGroupBulkDeleteMutation(
  options?: MutationProps<DeletedResult, IdsPayload>,
): UseMutationResult<DeletedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/user-group/bulk-delete', 'DELETE', options)
}

// -------------------------------------------------------------------------
// use-group-bulk-restore
// -------------------------------------------------------------------------

export function useGroupBulkRestoreMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/user-group/bulk-unarchive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-group-bulk-trash
// -------------------------------------------------------------------------

export function useGroupBulkTrashMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/user-group/bulk-archive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-group-create
// -------------------------------------------------------------------------

export function useGroupCreateMutation(
  options?: MutationProps<
    AdministratorUserGroupShowResponse,
    AdministratorUserGroupCreatePayload
  >,
): UseMutationResult<
  AdministratorUserGroupShowResponse,
  HTTPError,
  AdministratorUserGroupCreatePayload
> {
  return useJsonMutation('/user-group', 'POST', options)
}

// -------------------------------------------------------------------------
// use-group-delete
// -------------------------------------------------------------------------

export function useGroupDeleteMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/user-group', 'DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-group-empty-trash
// -------------------------------------------------------------------------

export function useGroupEmptyTrashMutation(
  options?: MutationProps<DeletedResult, void>,
): UseMutationResult<DeletedResult, HTTPError, void> {
  return useEmptyTrashMutation('/user-group/purge', options)
}

// -------------------------------------------------------------------------
// use-group-remove-from-trash
// -------------------------------------------------------------------------

export function useGroupRemoveFromTrashMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/user-group', 'PATCH', '/unarchive', options)
}

// -------------------------------------------------------------------------
// use-group-send-to-trash
// -------------------------------------------------------------------------

export function useGroupSendToTrashMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/user-group', 'PATCH', '/archive', options)
}

// -------------------------------------------------------------------------
// use-group-update
// -------------------------------------------------------------------------

export function useGroupUpdateMutation(
  options?: MutationProps<
    AdministratorUserGroupShowResponse,
    AdministratorUserGroupUpdatePayload
  >,
): UseMutationResult<
  AdministratorUserGroupShowResponse,
  HTTPError,
  AdministratorUserGroupUpdatePayload
> {
  return useUpdateByIdMutation('/user-group', 'PATCH', options)
}
