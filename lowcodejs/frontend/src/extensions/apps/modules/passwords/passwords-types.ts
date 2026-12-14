import type { QueryClient } from '@tanstack/react-query'

import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import type { JsonObject } from '@lowcodejs/shared'

// Mirror of the backend types (apps/modules/passwords).

// The response shape lives in the contract (`integrations/tanstack-query/`), like
// any other resource's: an extension is no exception to that boundary.
export type {
  PasswordChannel,
  PasswordEntry,
  PasswordEntrySummary,
} from '#/integrations/tanstack-query/queries/extensions/apps'

export type ChannelFormValues = {
  name: string
  description: string
  private: boolean
  members: Array<string>
}

export type EntryFormValues = {
  title: string
  username: string
  url: string
  secret: string
  notes: string
}

/**
 * From the form shape to the body the API receives. It lives here, and not in the
 * contract: it is a UI translation, and the `mutationFn` receives the ready body.
 */
export function channelPayload(values: ChannelFormValues): JsonObject {
  return {
    name: values.name,
    description: values.description.trim() || null,
    private: values.private,
    members: values.members,
  }
}

export function entryPayload(values: EntryFormValues): JsonObject {
  let notes: string | null = null
  if (values.notes.trim()) notes = values.notes

  return {
    title: values.title,
    username: values.username.trim() || null,
    url: values.url.trim() || null,
    secret: values.secret,
    notes,
  }
}

/** The `onSuccess` of the channel and password mutations: refetches the whole vault. */
export async function invalidatePasswords(
  _data: unknown,
  _variables: unknown,
  _onMutateResult: unknown,
  { client }: { client: QueryClient },
): Promise<void> {
  await invalidateResources(client, [['passwords']])
}
