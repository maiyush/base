import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type {
  AdministratorExtensionBulkConfigureTableSettingsResponse,
  AdministratorExtensionConfigureTableScopePayload,
  AdministratorExtensionShowResponse,
  AdministratorExtensionTogglePayload,
  JsonObject,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-extension-bulk-configure-table-settings
// -------------------------------------------------------------------------

/**
 * What the screen hands over: one configuration for every selected table. It
 * has no validator of its own because the mutation spreads it into the
 * `tableId -> settings` map the route body takes.
 */
type ExtensionBulkTableSettingsInput = {
  _id: string
  tableIds: Array<string>
  settings: JsonObject
}

type UseExtensionBulkConfigureTableSettingsProps = MutationProps<
  AdministratorExtensionBulkConfigureTableSettingsResponse,
  ExtensionBulkTableSettingsInput
>

export function useExtensionBulkConfigureTableSettingsMutation(
  options?: UseExtensionBulkConfigureTableSettingsProps,
): UseMutationResult<
  AdministratorExtensionBulkConfigureTableSettingsResponse,
  HTTPError,
  ExtensionBulkTableSettingsInput,
  unknown
> {
  return useMutation<
    AdministratorExtensionBulkConfigureTableSettingsResponse,
    HTTPError,
    ExtensionBulkTableSettingsInput
  >({
    ...options,
    mutationFn: async function ({
      _id,
      tableIds,
      settings,
    }: ExtensionBulkTableSettingsInput) {
      // The backend expects a tableId -> settings map; the UI applies the same
      // configuration to every selected table.
      const tableSettings = Object.fromEntries(
        tableIds.map((tableId) => [tableId, settings]),
      )

      const response =
        await request<AdministratorExtensionBulkConfigureTableSettingsResponse>(
          apiPath`/extensions/${_id}/bulk-table-settings`,
          {
            method: 'PATCH',
            body: JSON.stringify({ tableSettings }),
          },
        )
      return response
    },
  })
}

// -------------------------------------------------------------------------
// use-extension-configure-table-scope
// -------------------------------------------------------------------------

type UseExtensionConfigureTableScopeProps = MutationProps<
  AdministratorExtensionShowResponse,
  AdministratorExtensionConfigureTableScopePayload
>

export function useExtensionConfigureTableScopeMutation(
  options?: UseExtensionConfigureTableScopeProps,
): UseMutationResult<
  AdministratorExtensionShowResponse,
  HTTPError,
  AdministratorExtensionConfigureTableScopePayload,
  unknown
> {
  return useMutation<
    AdministratorExtensionShowResponse,
    HTTPError,
    AdministratorExtensionConfigureTableScopePayload
  >({
    ...options,
    mutationFn: async function ({
      _id,
      mode,
      tableIds,
    }: AdministratorExtensionConfigureTableScopePayload) {
      return request<AdministratorExtensionShowResponse>(
        apiPath`/extensions/${_id}/table-scope`,
        {
          method: 'PATCH',
          body: JSON.stringify({ mode, tableIds }),
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-extension-toggle
// -------------------------------------------------------------------------

type UseExtensionToggleProps = MutationProps<
  AdministratorExtensionShowResponse,
  AdministratorExtensionTogglePayload
>

export function useExtensionToggleMutation(
  options?: UseExtensionToggleProps,
): UseMutationResult<
  AdministratorExtensionShowResponse,
  HTTPError,
  AdministratorExtensionTogglePayload,
  unknown
> {
  return useMutation<
    AdministratorExtensionShowResponse,
    HTTPError,
    AdministratorExtensionTogglePayload
  >({
    ...options,
    mutationFn: async function ({
      _id,
      enabled,
    }: AdministratorExtensionTogglePayload) {
      return request<AdministratorExtensionShowResponse>(
        apiPath`/extensions/${_id}/toggle`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled }),
        },
      )
    },
  })
}
