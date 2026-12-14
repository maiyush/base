import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { JsonObject } from '@lowcodejs/shared'

import type { HTTPError } from '../../http'
import { apiPath, request } from '../../http'
import type {
  PasswordChannel,
  PasswordEntry,
} from '../../queries/extensions/apps'
import type { MutationProps } from '../_shared'

// -------------------------------------------------------------------------
// /e/apps/passwords: channels and credentials
// -------------------------------------------------------------------------

const PASSWORDS = '/e/apps/passwords'

type PasswordChannelCreatePayload = { body: JsonObject }

type PasswordChannelUpdatePayload = { channelId: string; body: JsonObject }

type PasswordChannelDeletePayload = { channelId: string }

export function usePasswordChannelCreateMutation(
  options?: MutationProps<PasswordChannel, PasswordChannelCreatePayload>,
): UseMutationResult<PasswordChannel, HTTPError, PasswordChannelCreatePayload> {
  return useMutation<PasswordChannel, HTTPError, PasswordChannelCreatePayload>({
    ...options,
    mutationFn: function ({ body }) {
      return request<PasswordChannel>(PASSWORDS.concat('/channels'), {
        method: 'POST',
        body: JSON.stringify(body),
      })
    },
  })
}

export function usePasswordChannelUpdateMutation(
  options?: MutationProps<PasswordChannel, PasswordChannelUpdatePayload>,
): UseMutationResult<PasswordChannel, HTTPError, PasswordChannelUpdatePayload> {
  return useMutation<PasswordChannel, HTTPError, PasswordChannelUpdatePayload>({
    ...options,
    mutationFn: function ({ channelId, body }) {
      return request<PasswordChannel>(
        PASSWORDS.concat(apiPath`/channels/${channelId}`),
        { method: 'PUT', body: JSON.stringify(body) },
      )
    },
  })
}

export function usePasswordChannelDeleteMutation(
  options?: MutationProps<{ _id: string }, PasswordChannelDeletePayload>,
): UseMutationResult<{ _id: string }, HTTPError, PasswordChannelDeletePayload> {
  return useMutation<{ _id: string }, HTTPError, PasswordChannelDeletePayload>({
    ...options,
    mutationFn: function ({ channelId }) {
      return request<{ _id: string }>(
        PASSWORDS.concat(apiPath`/channels/${channelId}`),
        { method: 'DELETE' },
      )
    },
  })
}

type PasswordEntryCreatePayload = { channelId: string; body: JsonObject }

type PasswordEntryUpdatePayload = {
  channelId: string
  entryId: string
  body: JsonObject
}

type PasswordEntryDeletePayload = { channelId: string; entryId: string }

export function usePasswordEntryCreateMutation(
  options?: MutationProps<PasswordEntry, PasswordEntryCreatePayload>,
): UseMutationResult<PasswordEntry, HTTPError, PasswordEntryCreatePayload> {
  return useMutation<PasswordEntry, HTTPError, PasswordEntryCreatePayload>({
    ...options,
    mutationFn: function ({ channelId, body }) {
      return request<PasswordEntry>(
        PASSWORDS.concat(apiPath`/channels/${channelId}/entries`),
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}

export function usePasswordEntryUpdateMutation(
  options?: MutationProps<PasswordEntry, PasswordEntryUpdatePayload>,
): UseMutationResult<PasswordEntry, HTTPError, PasswordEntryUpdatePayload> {
  return useMutation<PasswordEntry, HTTPError, PasswordEntryUpdatePayload>({
    ...options,
    mutationFn: function ({ channelId, entryId, body }) {
      return request<PasswordEntry>(
        PASSWORDS.concat(apiPath`/channels/${channelId}/entries/${entryId}`),
        { method: 'PUT', body: JSON.stringify(body) },
      )
    },
  })
}

export function usePasswordEntryDeleteMutation(
  options?: MutationProps<{ _id: string }, PasswordEntryDeletePayload>,
): UseMutationResult<{ _id: string }, HTTPError, PasswordEntryDeletePayload> {
  return useMutation<{ _id: string }, HTTPError, PasswordEntryDeletePayload>({
    ...options,
    mutationFn: function ({ channelId, entryId }) {
      return request<{ _id: string }>(
        PASSWORDS.concat(apiPath`/channels/${channelId}/entries/${entryId}`),
        { method: 'DELETE' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// /plugins/register-ip e /tools/generate-test-data
// -------------------------------------------------------------------------

type RegisterIpPayload = { slug: string; rowId: string }

export function useRegisterIpMutation(
  options?: MutationProps<{ ip: string }, RegisterIpPayload>,
): UseMutationResult<{ ip: string }, HTTPError, RegisterIpPayload> {
  return useMutation<{ ip: string }, HTTPError, RegisterIpPayload>({
    ...options,
    mutationFn: function ({ slug, rowId }) {
      return request<{ ip: string }>(
        apiPath`/plugins/register-ip/${slug}/${rowId}`,
        { method: 'POST' },
      )
    },
  })
}
