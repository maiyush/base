import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { USER_STATUS } from '#/lib/entity'
import { clearAccountStore } from '#/lib/local-store'
import { clearSignedOut, markSignedOut } from '#/lib/public-table-route'
import { disconnectAllSockets, reopenSockets } from '#/lib/socket-registry'
import {
  WORKSPACE_HEADER,
  electDefaultWorkspace,
  writeWorkspaceCookie,
} from '#/lib/workspace-cookie'
import type {
  AccountProfileConfirmEmailPayload,
  AccountProfileUpdatePayload,
  AdministratorUserCreatePayload,
  AdministratorUserShowResponse,
  AdministratorUserUpdatePayload,
  AdministratorWorkspaceShowResponse,
  AuthenticationSessionRequestCodePayload,
  AuthenticationSessionResetPasswordPayload,
  AuthenticationSessionSignInPayload,
  AuthenticationSessionSignUpPayload,
  AuthenticationSessionValidateCodePayload,
  JsonObject,
  ValueOf,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { request, requestChecked } from '../http'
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
import { isWorkspaceList } from '../queries/workspace'

// -------------------------------------------------------------------------
// use-authentication-request-code
// -------------------------------------------------------------------------

export function useAuthenticationRequestCodeMutation(
  options?: MutationProps<void, AuthenticationSessionRequestCodePayload>,
): UseMutationResult<void, HTTPError, AuthenticationSessionRequestCodePayload> {
  return useJsonMutation(
    '/authentication/recovery/request-code',
    'POST',
    options,
  )
}

// -------------------------------------------------------------------------
// use-authentication-reset-password
// -------------------------------------------------------------------------

export function useAuthenticationResetPasswordMutation(
  options?: MutationProps<void, AuthenticationSessionResetPasswordPayload>,
): UseMutationResult<
  void,
  HTTPError,
  AuthenticationSessionResetPasswordPayload
> {
  return useJsonMutation(
    '/authentication/recovery/update-password',
    'PUT',
    options,
  )
}

// -------------------------------------------------------------------------
// use-authentication-sign-in
// -------------------------------------------------------------------------

/**
 * What sign-in already read: the profile and the workspace list. The screen seeds
 * both into the cache, and `_private` does not fetch them again right after login (AUTH-04).
 */
export type SignInResult = {
  user: AdministratorUserShowResponse
  workspaces: Array<AdministratorWorkspaceShowResponse>
}

type UseAuthenticationSignInProps = MutationProps<
  SignInResult,
  AuthenticationSessionSignInPayload
>

/**
 * The sign-in itself, outside the hook: it is what can be tested without mounting React.
 *
 * `POST /authentication/sign-in` writes the session cookies before the rest
 * runs. If `/profile` or `/workspaces` fails after it, the screen shows "did not
 * sign in", but the session already existed, and the next F5 came in signed in with no
 * workspace. The failure undoes the session that was just born.
 */
export async function signIn(
  payload: AuthenticationSessionSignInPayload,
): Promise<SignInResult> {
  await request<void>('/authentication/sign-in', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  clearSignedOut()
  reopenSockets()

  try {
    // The active workspace must exist before the first scoped request:
    // without it the header does not go out, and the backend does not guess; the request
    // would fall on the instance administration plane, with no domain data at all.
    // The list comes from the installation plane (empty `X-Workspace`): it is what
    // says which workspaces the account has, and a cookie from another account must not
    // scope it.
    const workspaces = await requestChecked('/workspaces', isWorkspaceList, {
      headers: { [WORKSPACE_HEADER]: '' },
    })
    writeWorkspaceCookie(electDefaultWorkspace(workspaces.data)?.slug ?? null)

    // **After** the workspace: the profile carries `capabilities` and `groupIds` of the
    // current plane, and the screen seeds it into the cache. Read before, they were the
    // installation's, and a member with MANAGE_MENU in the workspace did not see "Menus" nor
    // the menu restricted to their group until the first F5 (GRP-01, MENU-06).
    const user = await request<AdministratorUserShowResponse>('/profile')

    return { user, workspaces: workspaces.data }
  } catch (error) {
    try {
      await signOut()
    } catch {
      // The local cleanup of `signOut` runs in its `finally`; the error that
      // matters to the screen is the original, not the undo one.
    }
    throw error
  }
}

export function useAuthenticationSignInMutation(
  options?: UseAuthenticationSignInProps,
): UseMutationResult<
  SignInResult,
  HTTPError,
  AuthenticationSessionSignInPayload
> {
  return useMutation<
    SignInResult,
    HTTPError,
    AuthenticationSessionSignInPayload
  >({
    ...options,
    mutationFn: signIn,
  })
}

// -------------------------------------------------------------------------
// use-authentication-sign-out
// -------------------------------------------------------------------------

type SignOutPayload = { all?: boolean } | void

type SignOutResponse = { message: string; activeAccountId: string | null }

type UseAuthenticationSignOutProps = MutationProps<
  SignOutResponse,
  SignOutPayload
>

/**
 * The sign-out itself, outside the hook: it is what can be tested without mounting React.
 */
export async function signOut(
  payload?: SignOutPayload,
): Promise<SignOutResponse> {
  // Before the POST: after it the server has already discarded the socket session, and
  // the in-flight long-poll came back 400 "Session ID unknown" (AUTH-06).
  disconnectAllSockets()
  try {
    return await request<SignOutResponse>('/authentication/sign-out', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    })
  } finally {
    // In `finally`, not after the `await`: with the endpoint failing
    // (access token already expired, network down) the cleanup did not run, and the
    // workspace, the chat history and the upload resumes of the account that
    // left stayed for the next one; the same argument as the `onSettled` that
    // clears the cache.
    //
    // The workspace belongs to the session that left. Without this the cookie survived
    // the logout, and the next account signed in on this tab sent `X-Workspace`
    // of a workspace of the previous user, where it may not even be a member
    // (403), and whose data it should not see. It applies to both exits:
    // signing out for good and falling into the next account (the backend promotes the
    // next one from `accountSessions`). The default is re-elected by
    // `navigateToInitialRoute` in `layout/profile.tsx`.
    writeWorkspaceCookie(null)
    markSignedOut()

    // What `localStorage` keeps from the account that left: chat history,
    // upload resumes, columns and filters per table, forum mentions.
    clearAccountStore()
  }
}

/**
 * The caller clears the cache, in `onSettled`; the only `clear()` the
 * app should have: even with the endpoint failing (access token already expired), the
 * session dies anyway, and clearing only on success would leave the previous
 * user's name on the screen of whoever signs in next.
 */
export function useAuthenticationSignOutMutation(
  options?: UseAuthenticationSignOutProps,
): UseMutationResult<SignOutResponse, HTTPError, SignOutPayload> {
  return useMutation<SignOutResponse, HTTPError, SignOutPayload>({
    ...options,
    mutationFn: signOut,
  })
}

// -------------------------------------------------------------------------
// use-authentication-sign-up
// -------------------------------------------------------------------------

export function useAuthenticationSignUpMutation(
  options?: MutationProps<void, AuthenticationSessionSignUpPayload>,
): UseMutationResult<void, HTTPError, AuthenticationSessionSignUpPayload> {
  return useJsonMutation('/authentication/sign-up', 'POST', options)
}

// -------------------------------------------------------------------------
// use-authentication-validate-code
// -------------------------------------------------------------------------

type ValidateCodeResponse = {
  user: AdministratorUserShowResponse
}

export function useAuthenticationValidateCodeMutation(
  options?: MutationProps<
    ValidateCodeResponse,
    AuthenticationSessionValidateCodePayload
  >,
): UseMutationResult<
  ValidateCodeResponse,
  HTTPError,
  AuthenticationSessionValidateCodePayload
> {
  return useJsonMutation(
    '/authentication/recovery/validate-code',
    'POST',
    options,
  )
}

// -------------------------------------------------------------------------
// use-profile-confirm-email
// -------------------------------------------------------------------------

export function useProfileConfirmEmailMutation(
  options?: MutationProps<void, AccountProfileConfirmEmailPayload>,
): UseMutationResult<void, HTTPError, AccountProfileConfirmEmailPayload> {
  return useJsonMutation('/profile/confirm-email', 'POST', options)
}

// -------------------------------------------------------------------------
// use-profile-update
// -------------------------------------------------------------------------

export function useProfileUpdateMutation(
  options?: MutationProps<
    AdministratorUserShowResponse,
    AccountProfileUpdatePayload
  >,
): UseMutationResult<
  AdministratorUserShowResponse,
  HTTPError,
  AccountProfileUpdatePayload
> {
  return useJsonMutation('/profile', 'PUT', options)
}

// -------------------------------------------------------------------------
// use-user-bulk-delete
// -------------------------------------------------------------------------

export function useUserBulkDeleteMutation(
  options?: MutationProps<DeletedResult, IdsPayload>,
): UseMutationResult<DeletedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/users/bulk-delete', 'DELETE', options)
}

// -------------------------------------------------------------------------
// use-user-bulk-restore
// -------------------------------------------------------------------------

export function useUserBulkRestoreMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/users/bulk-unarchive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-user-bulk-trash
// -------------------------------------------------------------------------

export function useUserBulkTrashMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/users/bulk-archive', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-user-bulk-update
// -------------------------------------------------------------------------

type UseUserBulkUpdatePayload = {
  ids: Array<string>
  status: ValueOf<typeof USER_STATUS>
}

export function useUserBulkUpdateMutation(
  options?: MutationProps<ModifiedResult, UseUserBulkUpdatePayload>,
): UseMutationResult<ModifiedResult, HTTPError, UseUserBulkUpdatePayload> {
  return useJsonMutation('/users/bulk-update', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-user-create
// -------------------------------------------------------------------------

export function useUserCreateMutation(
  options?: MutationProps<
    AdministratorUserShowResponse,
    AdministratorUserCreatePayload
  >,
): UseMutationResult<
  AdministratorUserShowResponse,
  HTTPError,
  AdministratorUserCreatePayload
> {
  return useJsonMutation('/users', 'POST', options)
}

// -------------------------------------------------------------------------
// use-user-delete
// -------------------------------------------------------------------------

export function useUserDeleteMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/users', 'DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-user-empty-trash
// -------------------------------------------------------------------------

export function useUserEmptyTrashMutation(
  options?: MutationProps<DeletedResult, void>,
): UseMutationResult<DeletedResult, HTTPError, void> {
  return useEmptyTrashMutation('/users/purge', options)
}

// -------------------------------------------------------------------------
// use-user-remove-from-trash
// -------------------------------------------------------------------------

export function useUserRemoveFromTrashMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/users', 'PATCH', '/unarchive', options)
}

// -------------------------------------------------------------------------
// use-user-send-to-trash
// -------------------------------------------------------------------------

export function useUserSendToTrashMutation(
  options?: MutationProps<null, IdPayload>,
): UseMutationResult<null, HTTPError, IdPayload> {
  return useIdRouteMutation('/users', 'PATCH', '/archive', options)
}

// -------------------------------------------------------------------------
// use-user-update
// -------------------------------------------------------------------------

export function useUserUpdateMutation(
  options?: MutationProps<
    AdministratorUserShowResponse,
    AdministratorUserUpdatePayload
  >,
): UseMutationResult<
  AdministratorUserShowResponse,
  HTTPError,
  AdministratorUserUpdatePayload
> {
  return useUpdateByIdMutation('/users', 'PATCH', options)
}

/**
 * Multi-account: promotes another session from `accountSessions` to active. The
 * screen clears the cache; all the loaded cache belongs to the account leaving.
 */
export function useAuthenticationSwitchAccountMutation(
  options?: MutationProps<void, JsonObject>,
): UseMutationResult<void, HTTPError, JsonObject> {
  return useJsonMutation('/authentication/switch-account', 'POST', options)
}
