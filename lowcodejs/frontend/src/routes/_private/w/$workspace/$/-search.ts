import { text } from '#/lib/list-search'
import type { RouteSearch } from '#/lib/list-search'

export type WorkspaceEntrySearch = RouteSearch<{ _id?: string }>

/**
 * Only `_id` matters here (it identifies the record in the link by id); the
 * rest of the query goes on untouched to the real route via
 * `window.location.search`.
 */
export const validateWorkspaceEntrySearch = (
  search: Partial<WorkspaceEntrySearch>,
): WorkspaceEntrySearch => ({ _id: text(search._id) })
