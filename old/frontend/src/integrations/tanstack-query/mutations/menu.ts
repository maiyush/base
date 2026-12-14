import type { UseMutationResult } from '@tanstack/react-query'

import type {
  AdministratorMenuCreatePayload,
  AdministratorMenuReorderPayload,
  AdministratorMenuShowResponse,
  AdministratorMenuUpdatePayload,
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
// use-menu-bulk-delete
// -------------------------------------------------------------------------

export function useMenuBulkDeleteMutation(
  options?: MutationProps<DeletedResult, IdsPayload>,
): UseMutationResult<DeletedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/menu/bulk-delete', 'DELETE', options)
}

// -------------------------------------------------------------------------
// use-menu-bulk-restore
// -------------------------------------------------------------------------

export function useMenuBulkRestoreMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/menu/bulk-unarchive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-menu-bulk-trash
// -------------------------------------------------------------------------

export function useMenuBulkTrashMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/menu/bulk-archive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-menu-create
// -------------------------------------------------------------------------

export function useMenuCreateMutation(
  options?: MutationProps<
    AdministratorMenuShowResponse,
    AdministratorMenuCreatePayload
  >,
): UseMutationResult<
  AdministratorMenuShowResponse,
  HTTPError,
  AdministratorMenuCreatePayload
> {
  return useJsonMutation('/menu', 'POST', options)
}

// -------------------------------------------------------------------------
// use-menu-empty-trash
// -------------------------------------------------------------------------

export function useMenuEmptyTrashMutation(
  options?: MutationProps<DeletedResult, void>,
): UseMutationResult<DeletedResult, HTTPError, void> {
  return useEmptyTrashMutation('/menu/purge', options)
}

// -------------------------------------------------------------------------
// use-menu-reorder
// -------------------------------------------------------------------------

export function useMenuReorderMutation(
  options?: MutationProps<null, AdministratorMenuReorderPayload>,
): UseMutationResult<null, HTTPError, AdministratorMenuReorderPayload> {
  return useJsonMutation('/menu/reorder', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-menu-update
// -------------------------------------------------------------------------

export function useMenuUpdateMutation(
  options?: MutationProps<
    AdministratorMenuShowResponse,
    AdministratorMenuUpdatePayload
  >,
): UseMutationResult<
  AdministratorMenuShowResponse,
  HTTPError,
  AdministratorMenuUpdatePayload
> {
  return useUpdateByIdMutation('/menu', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-menu-trash / -restore e use-authentication-switch-account
// -------------------------------------------------------------------------

export function useMenuTrashMutation(
  options?: MutationProps<void, IdPayload>,
): UseMutationResult<void, HTTPError, IdPayload> {
  return useIdRouteMutation('/menu', 'PATCH', '/archive', options)
}

export function useMenuRestoreMutation(
  options?: MutationProps<void, IdPayload>,
): UseMutationResult<void, HTTPError, IdPayload> {
  return useIdRouteMutation('/menu', 'PATCH', '/unarchive', options)
}
