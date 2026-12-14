import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { shapeGuard } from '#/lib/payload-guard'
import { setupSecretHeader } from '#/lib/setup-secret'
import type {
  AdministratorSettingShowResponse,
  AdministratorSettingUpdatePayload,
  SetupStepStatusResponse,
  SetupStepSubmitAdminPayload,
  SetupStepSubmitDatabasePayload,
  SetupStepSubmitEmailPayload,
  SetupStepSubmitLogosPayload,
  SetupStepSubmitNamePayload,
  SetupStepSubmitPagingPayload,
  SetupStepSubmitStoragePayload,
  SetupStepSubmitUploadPayload,
} from '@lowcodejs/shared'

import type { HTTPError, SendInit } from '../http'
import { request, requestChecked } from '../http'
import { useJsonMutation } from './_shared'
import type { MutationProps } from './_shared'

/** The wizard secret, read on every submit (`lib/setup-secret`). */
function setupInit(): SendInit {
  return { headers: setupSecretHeader() }
}

// -------------------------------------------------------------------------
// use-setting-update
// -------------------------------------------------------------------------

export function useSettingUpdateMutation(
  options?: MutationProps<
    AdministratorSettingShowResponse,
    AdministratorSettingUpdatePayload
  >,
): UseMutationResult<
  AdministratorSettingShowResponse,
  HTTPError,
  AdministratorSettingUpdatePayload
> {
  return useJsonMutation('/setting', 'PUT', options)
}

// -------------------------------------------------------------------------
// use-setting-test-connection
// -------------------------------------------------------------------------

export type SettingTestConnectionTarget = 'storage' | 'email'

export type SettingTestConnectionResult = {
  success: boolean
  message: string
}

/**
 * What to test: S3 (`storage`) or SMTP (`email`). Without `body` it tests the
 * already saved configuration; with `body`, the form values without saving (an
 * empty credential uses the one saved on the server).
 */
export type SettingTestConnectionRequest = {
  readonly target: SettingTestConnectionTarget
  readonly body?: Record<string, string | number | null>
}

/** The `{ message }` of the send tests (email, storage), read directly. */
const isMessageBody = shapeGuard<{ message: string }>({ message: 'string' })

/** The Settings "Testar conexao". */
export function useSettingTestConnectionMutation(
  options?: MutationProps<
    SettingTestConnectionResult,
    SettingTestConnectionRequest
  >,
): UseMutationResult<
  SettingTestConnectionResult,
  HTTPError,
  SettingTestConnectionRequest
> {
  return useMutation<
    SettingTestConnectionResult,
    HTTPError,
    SettingTestConnectionRequest
  >({
    ...options,
    mutationFn: async function ({ target, body }) {
      if (body) {
        // 2xx is success: the form values endpoint only returns the message.
        const data = await requestChecked(
          '/setting/test-'.concat(target),
          isMessageBody,
          { method: 'POST', body: JSON.stringify(body) },
        )
        return { success: true, message: data.message }
      }
      return request<SettingTestConnectionResult>('/setting/test-connection', {
        method: 'POST',
        body: JSON.stringify({ target }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-setup-submit-admin
// -------------------------------------------------------------------------

export function useSetupSubmitAdminMutation(
  options?: MutationProps<SetupStepStatusResponse, SetupStepSubmitAdminPayload>,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitAdminPayload
> {
  return useJsonMutation('/setup/step/admin', 'POST', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-email
// -------------------------------------------------------------------------

export function useSetupSubmitEmailMutation(
  options?: MutationProps<SetupStepStatusResponse, SetupStepSubmitEmailPayload>,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitEmailPayload
> {
  return useJsonMutation('/setup/step/email', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-logos
// -------------------------------------------------------------------------

export function useSetupSubmitLogosMutation(
  options?: MutationProps<SetupStepStatusResponse, SetupStepSubmitLogosPayload>,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitLogosPayload
> {
  return useJsonMutation('/setup/step/logos', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-name
// -------------------------------------------------------------------------

export function useSetupSubmitNameMutation(
  options?: MutationProps<SetupStepStatusResponse, SetupStepSubmitNamePayload>,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitNamePayload
> {
  return useJsonMutation('/setup/step/name', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-paging
// -------------------------------------------------------------------------

export function useSetupSubmitPagingMutation(
  options?: MutationProps<
    SetupStepStatusResponse,
    SetupStepSubmitPagingPayload
  >,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitPagingPayload
> {
  return useJsonMutation('/setup/step/paging', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-database
// -------------------------------------------------------------------------

export function useSetupSubmitDatabaseMutation(
  options?: MutationProps<
    SetupStepStatusResponse,
    SetupStepSubmitDatabasePayload
  >,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitDatabasePayload
> {
  return useJsonMutation('/setup/step/database', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-storage
// -------------------------------------------------------------------------

export function useSetupSubmitStorageMutation(
  options?: MutationProps<
    SetupStepStatusResponse,
    SetupStepSubmitStoragePayload
  >,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitStoragePayload
> {
  return useJsonMutation('/setup/step/storage', 'PUT', options, setupInit)
}

// -------------------------------------------------------------------------
// use-setup-submit-upload
// -------------------------------------------------------------------------

export function useSetupSubmitUploadMutation(
  options?: MutationProps<
    SetupStepStatusResponse,
    SetupStepSubmitUploadPayload
  >,
): UseMutationResult<
  SetupStepStatusResponse,
  HTTPError,
  SetupStepSubmitUploadPayload
> {
  return useJsonMutation('/setup/step/upload', 'PUT', options, setupInit)
}
