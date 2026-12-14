import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { downloadJson } from '#/lib/csv-export'
import { search } from '#/lib/list-search'
import type {
  AdministratorWorkspaceCreatePayload,
  AdministratorWorkspaceDeletePayload,
  AdministratorWorkspaceExportPayload,
  AdministratorWorkspaceImportPayload,
  AdministratorWorkspaceMemberInvitePayload,
  AdministratorWorkspaceMemberRemovePayload,
  AdministratorWorkspaceMemberShowResponse,
  AdministratorWorkspaceMemberUpdateGroupsPayload,
  AdministratorWorkspaceShowResponse,
  AdministratorWorkspaceUpdatePayload,
  Merge,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { LONG_TIMEOUT, apiPath, request } from '../http'
import {
  longInit,
  useIdRouteMutation,
  useJsonMutation,
  useUpdateByIdMutation,
} from './_shared'
import type { MutationProps } from './_shared'

/**
 * The member routes take the workspace in the path (`/workspaces/:_id/members`)
 * and the body from the validator; the mutations receive both in one object,
 * the same composition the backend use-cases make.
 */
type WorkspaceRef = {
  workspaceId: AdministratorWorkspaceMemberRemovePayload['_id']
}

type WorkspaceMemberInviteInput = Merge<
  WorkspaceRef,
  AdministratorWorkspaceMemberInvitePayload
>

type WorkspaceMemberRemoveInput = Merge<
  WorkspaceRef,
  Pick<AdministratorWorkspaceMemberRemovePayload, 'userId'>
>

type WorkspaceMemberUpdateGroupsInput = Merge<
  WorkspaceMemberRemoveInput,
  AdministratorWorkspaceMemberUpdateGroupsPayload
>

/** The edit route takes the id in the path and the validator body. */
type WorkspaceUpdateInput = Merge<
  AdministratorWorkspaceDeletePayload,
  AdministratorWorkspaceUpdatePayload
>

// -------------------------------------------------------------------------
// use-workspace-create
// -------------------------------------------------------------------------

export function useWorkspaceCreateMutation(
  options?: MutationProps<
    AdministratorWorkspaceShowResponse,
    AdministratorWorkspaceCreatePayload
  >,
): UseMutationResult<
  AdministratorWorkspaceShowResponse,
  HTTPError,
  AdministratorWorkspaceCreatePayload
> {
  // Provisions the database and, with a template, clones the whole structure inside
  // the request.
  return useJsonMutation('/workspaces', 'POST', options, longInit)
}

// -------------------------------------------------------------------------
// use-workspace-delete
// -------------------------------------------------------------------------

type UseWorkspaceDeleteProps = MutationProps<
  null,
  AdministratorWorkspaceDeletePayload
>

/**
 * Deletion is a soft delete: the workspace data remains, and that is why its
 * identifier does not become free again.
 */
export function useWorkspaceDeleteMutation(
  options?: UseWorkspaceDeleteProps,
): UseMutationResult<
  null,
  HTTPError,
  AdministratorWorkspaceDeletePayload,
  unknown
> {
  return useMutation<null, HTTPError, AdministratorWorkspaceDeletePayload>({
    ...options,
    mutationFn: async function (payload: AdministratorWorkspaceDeletePayload) {
      await request<void>(apiPath`/workspaces/${payload._id}/archive`, {
        method: 'PATCH',
      })
      return null
    },
  })
}

// -------------------------------------------------------------------------
// use-workspace-export
// -------------------------------------------------------------------------

type UseWorkspaceExportProps = MutationProps<
  null,
  AdministratorWorkspaceExportPayload
>

/**
 * Downloads the workspace as a JSON file.
 *
 * A mutation, not a query: exporting is an action the operator triggers, and the
 * result is a download; there is nothing to cache or revalidate.
 */
export function useWorkspaceExportMutation(
  options?: UseWorkspaceExportProps,
): UseMutationResult<
  null,
  HTTPError,
  AdministratorWorkspaceExportPayload,
  unknown
> {
  return useMutation<null, HTTPError, AdministratorWorkspaceExportPayload>({
    ...options,
    mutationFn: async function (payload: AdministratorWorkspaceExportPayload) {
      const data = await request<unknown>(
        apiPath`/workspaces/${payload._id}/export`.concat(
          search({ rows: payload.rows }),
        ),
        { timeout: LONG_TIMEOUT },
      )

      downloadJson(data, `workspace-${payload.slug}.json`)

      return null
    },
  })
}

// -------------------------------------------------------------------------
// use-workspace-import
// -------------------------------------------------------------------------

/**
 * Creates a new workspace from an exported package. It is a copy: the source
 * workspace stays where it was.
 */
export function useWorkspaceImportMutation(
  options?: MutationProps<
    AdministratorWorkspaceShowResponse,
    AdministratorWorkspaceImportPayload
  >,
): UseMutationResult<
  AdministratorWorkspaceShowResponse,
  HTTPError,
  AdministratorWorkspaceImportPayload
> {
  return useJsonMutation('/workspaces/import', 'POST', options, longInit)
}

// -------------------------------------------------------------------------
// use-workspace-member-invite
// -------------------------------------------------------------------------

type UseWorkspaceMemberInviteProps = MutationProps<
  AdministratorWorkspaceMemberShowResponse,
  WorkspaceMemberInviteInput
>

export function useWorkspaceMemberInviteMutation(
  options?: UseWorkspaceMemberInviteProps,
): UseMutationResult<
  AdministratorWorkspaceMemberShowResponse,
  HTTPError,
  WorkspaceMemberInviteInput,
  unknown
> {
  return useMutation<
    AdministratorWorkspaceMemberShowResponse,
    HTTPError,
    WorkspaceMemberInviteInput
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceMemberInviteInput) {
      const { workspaceId, ...rest } = payload
      return request<AdministratorWorkspaceMemberShowResponse>(
        apiPath`/workspaces/${workspaceId}/members`,
        {
          method: 'POST',
          body: JSON.stringify(rest),
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-workspace-member-remove
// -------------------------------------------------------------------------

type UseWorkspaceMemberRemoveProps = MutationProps<
  null,
  WorkspaceMemberRemoveInput
>

export function useWorkspaceMemberRemoveMutation(
  options?: UseWorkspaceMemberRemoveProps,
): UseMutationResult<null, HTTPError, WorkspaceMemberRemoveInput, unknown> {
  return useMutation<null, HTTPError, WorkspaceMemberRemoveInput>({
    ...options,
    mutationFn: async function (payload: WorkspaceMemberRemoveInput) {
      const { workspaceId, userId } = payload
      await request<void>(
        apiPath`/workspaces/${workspaceId}/members/${userId}`,
        {
          method: 'DELETE',
        },
      )
      return null
    },
  })
}

// -------------------------------------------------------------------------
// use-workspace-member-update-groups
// -------------------------------------------------------------------------

type UseWorkspaceMemberUpdateGroupsProps = MutationProps<
  AdministratorWorkspaceMemberShowResponse,
  WorkspaceMemberUpdateGroupsInput
>

export function useWorkspaceMemberUpdateGroupsMutation(
  options?: UseWorkspaceMemberUpdateGroupsProps,
): UseMutationResult<
  AdministratorWorkspaceMemberShowResponse,
  HTTPError,
  WorkspaceMemberUpdateGroupsInput,
  unknown
> {
  return useMutation<
    AdministratorWorkspaceMemberShowResponse,
    HTTPError,
    WorkspaceMemberUpdateGroupsInput
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceMemberUpdateGroupsInput) {
      const { workspaceId, userId, groups } = payload
      return request<AdministratorWorkspaceMemberShowResponse>(
        apiPath`/workspaces/${workspaceId}/members/${userId}`,
        {
          method: 'PUT',
          body: JSON.stringify({ groups }),
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-workspace-restore
// -------------------------------------------------------------------------

/**
 * Takes the workspace out of the trash. Also returns the memberships archived in
 * cascade by the deletion; without them the workspace would come back with nobody
 * inside, not even the owner.
 */
export function useWorkspaceRestoreMutation(
  options?: MutationProps<
    AdministratorWorkspaceShowResponse,
    AdministratorWorkspaceDeletePayload
  >,
): UseMutationResult<
  AdministratorWorkspaceShowResponse,
  HTTPError,
  AdministratorWorkspaceDeletePayload
> {
  return useIdRouteMutation('/workspaces', 'PATCH', '/unarchive', options)
}

/**
 * Permanently deletes a workspace that is in the trash: members, settings, data
 * table database and files. Irreversible; MASTER only.
 */
export function useWorkspacePermanentDeleteMutation(
  options?: MutationProps<null, AdministratorWorkspaceDeletePayload>,
): UseMutationResult<null, HTTPError, AdministratorWorkspaceDeletePayload> {
  return useIdRouteMutation('/workspaces', 'DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-workspace-set-default
// -------------------------------------------------------------------------

/**
 * Promotes the workspace to installation default. The previous one loses the mark;
 * there is exactly one, guaranteed by a partial unique index in the database.
 */
export function useWorkspaceSetDefaultMutation(
  options?: MutationProps<
    AdministratorWorkspaceShowResponse,
    AdministratorWorkspaceDeletePayload
  >,
): UseMutationResult<
  AdministratorWorkspaceShowResponse,
  HTTPError,
  AdministratorWorkspaceDeletePayload
> {
  return useIdRouteMutation('/workspaces', 'PATCH', '/default', options)
}

// -------------------------------------------------------------------------
// use-workspace-update
// -------------------------------------------------------------------------

export function useWorkspaceUpdateMutation(
  options?: MutationProps<
    AdministratorWorkspaceShowResponse,
    WorkspaceUpdateInput
  >,
): UseMutationResult<
  AdministratorWorkspaceShowResponse,
  HTTPError,
  WorkspaceUpdateInput
> {
  return useUpdateByIdMutation('/workspaces', 'PUT', options)
}
