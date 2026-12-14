import type { QueryClient } from '@tanstack/react-query'

import {
  fieldQueryOptions,
  groupFieldQueryOptions,
} from '#/integrations/tanstack-query/queries/field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { FIELD_TYPE } from '#/lib/entity'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

type LoadFieldInput = {
  readonly queryClient: QueryClient
  readonly slug: string
  readonly fieldId: string
  /** The field group slug, when the field lives inside a group. */
  readonly group?: string
}

/**
 * The loader of the field detail and of its edit: the table and the field (of
 * the table or of a field group), together.
 *
 * The promises go back to the router (doc: guide/external-data-loading): without
 * that the loader ended right away, the error (field 404, 403) became a loose
 * rejection, and the screen mounted without data instead of falling into `errorComponent`.
 *
 * The 404 (a field or table that does not exist, or a field removed together with the
 * relationship target table) becomes "Pagina nao encontrada": as an error, on
 * SSR it was 500 and "Algo deu errado".
 */
export async function loadField({
  queryClient,
  slug,
  fieldId,
  group,
}: LoadFieldInput): Promise<WorkspaceFieldShowResponse> {
  const table = queryClient.query({
    ...tableQueryOptions(slug),
    staleTime: 'static',
  })
  if (group) {
    const [, field] = await loadOrNotFound(
      Promise.all([
        table,
        queryClient.query({
          ...groupFieldQueryOptions(slug, group, fieldId),
          staleTime: 'static',
        }),
      ]),
    )
    return field
  }
  const [, field] = await loadOrNotFound(
    Promise.all([
      table,
      queryClient.query({
        ...fieldQueryOptions(slug, fieldId),
        staleTime: 'static',
      }),
    ]),
  )
  return field
}

/**
 * Whether the field opens the edit form: not in the trash, and not locked by
 * a preset (a native field keeps its label editable, a dropdown its options).
 */
export function isFieldEditable(field: WorkspaceFieldShowResponse): boolean {
  if (field.trashed) return false
  if (!field.locked) return true
  return Boolean(field.native) || field.type === FIELD_TYPE.DROPDOWN
}
