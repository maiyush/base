import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { ConditionalFieldsConfig } from '#/lib/conditional-form-rules'
import type { JsonObject, JsonValue } from '@lowcodejs/shared'

import type { HTTPError } from '../../http'
import { apiPath, request } from '../../http'
import type { CascadeDropdownConfig } from '../../queries/extensions/forms'
import type { MutationProps } from '../_shared'

// -------------------------------------------------------------------------
// /plugins/cascade-dropdown e /plugins/conditional-fields
// -------------------------------------------------------------------------

type CascadeDropdownConfigSavePayload = {
  tableSlug: string
  fieldId: string
  body: JsonObject
}

export function useCascadeDropdownConfigSaveMutation(
  options?: MutationProps<
    CascadeDropdownConfig,
    CascadeDropdownConfigSavePayload
  >,
): UseMutationResult<
  CascadeDropdownConfig,
  HTTPError,
  CascadeDropdownConfigSavePayload
> {
  return useMutation<
    CascadeDropdownConfig,
    HTTPError,
    CascadeDropdownConfigSavePayload
  >({
    ...options,
    mutationFn: function ({ tableSlug, fieldId, body }) {
      return request<CascadeDropdownConfig>(
        apiPath`/plugins/cascade-dropdown/tables/${tableSlug}/fields/${fieldId}/config`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    },
  })
}

type ConditionalFieldsConfigSavePayload = {
  tableSlug: string
  rules: JsonValue
}

export function useConditionalFieldsConfigSaveMutation(
  options?: MutationProps<
    ConditionalFieldsConfig,
    ConditionalFieldsConfigSavePayload
  >,
): UseMutationResult<
  ConditionalFieldsConfig,
  HTTPError,
  ConditionalFieldsConfigSavePayload
> {
  return useMutation<
    ConditionalFieldsConfig,
    HTTPError,
    ConditionalFieldsConfigSavePayload
  >({
    ...options,
    mutationFn: function ({ tableSlug, rules }) {
      return request<ConditionalFieldsConfig>(
        apiPath`/plugins/conditional-fields/tables/${tableSlug}/config`,
        { method: 'PUT', body: JSON.stringify({ rules }) },
      )
    },
  })
}
