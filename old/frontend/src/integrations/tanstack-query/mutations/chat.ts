import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { FileData } from '#/lib/chat-history'

import type { HTTPError } from '../http'
import { LONG_TIMEOUT, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-chat-upload
// -------------------------------------------------------------------------

/**
 * One of the binaries that go through the API instead of the bucket (list in
 * `frontend/AGENTS.md`): the chat needs to read the content. No `Content-Type`: `FormData` builds it.
 */
type ChatUploadPayload = { form: FormData }

export function useChatUploadMutation(
  options?: MutationProps<FileData, ChatUploadPayload>,
): UseMutationResult<FileData, HTTPError, ChatUploadPayload> {
  return useMutation<FileData, HTTPError, ChatUploadPayload>({
    ...options,
    mutationFn: function ({ form }) {
      return request<FileData>('/chat/upload', {
        method: 'POST',
        body: form,
        // A PDF goes through text extraction on the server before responding.
        timeout: LONG_TIMEOUT,
      })
    },
  })
}
