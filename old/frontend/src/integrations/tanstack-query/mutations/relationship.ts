import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type {
  JsonObject,
  Merge,
  WorkspaceRelationshipLinkResponse,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-relationship-link-create
// -------------------------------------------------------------------------

type UseRelationshipLinkCreateContext = {
  tableSlug: string
  relationshipId: string
  side: 'source' | 'target'
  recordId: string
}

type UseRelationshipLinkCreatePayload = {
  otherId: string
  metadata?: JsonObject
}

type UseRelationshipLinkCreateProps = Merge<
  UseRelationshipLinkCreateContext,
  MutationProps<
    WorkspaceRelationshipLinkResponse,
    UseRelationshipLinkCreatePayload
  >
>

export function useRelationshipLinkCreateMutation(
  options: UseRelationshipLinkCreateProps,
): UseMutationResult<
  WorkspaceRelationshipLinkResponse,
  HTTPError,
  UseRelationshipLinkCreatePayload
> {
  const { tableSlug, relationshipId, side, recordId, ...mutationOptions } =
    options
  return useMutation<
    WorkspaceRelationshipLinkResponse,
    HTTPError,
    UseRelationshipLinkCreatePayload
  >({
    ...mutationOptions,
    mutationFn: async function (
      payload: UseRelationshipLinkCreatePayload,
    ): Promise<WorkspaceRelationshipLinkResponse> {
      const route = apiPath`/tables/${tableSlug}/relationships/${relationshipId}/links`
      return request<WorkspaceRelationshipLinkResponse>(route, {
        method: 'POST',
        body: JSON.stringify({
          side,
          recordId,
          otherId: payload.otherId,
          ...(payload.metadata && { metadata: payload.metadata }),
        }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-relationship-link-delete
// -------------------------------------------------------------------------

// Only the path: the link is already identified by id, with no side or record.
type RelationshipLinkRouteContext = {
  tableSlug: string
  relationshipId: string
}

type UseRelationshipLinkDeletePayload = { linkId: string }

type UseRelationshipLinkDeleteProps = Merge<
  RelationshipLinkRouteContext,
  MutationProps<null, UseRelationshipLinkDeletePayload>
>

export function useRelationshipLinkDeleteMutation(
  options: UseRelationshipLinkDeleteProps,
): UseMutationResult<null, HTTPError, UseRelationshipLinkDeletePayload> {
  const { tableSlug, relationshipId, ...mutationOptions } = options
  return useMutation<null, HTTPError, UseRelationshipLinkDeletePayload>({
    ...mutationOptions,
    mutationFn: async function (
      payload: UseRelationshipLinkDeletePayload,
    ): Promise<null> {
      const route = apiPath`/tables/${tableSlug}/relationships/${relationshipId}/links/${payload.linkId}`
      const response = await request<null>(route, { method: 'DELETE' })
      return response
    },
  })
}

// -------------------------------------------------------------------------
// use-relationship-links-reorder
// -------------------------------------------------------------------------

type ReorderItem = { linkId: string; order: number }

type UseRelationshipLinksReorderPayload = { items: Array<ReorderItem> }

type UseRelationshipLinksReorderProps = Merge<
  RelationshipLinkRouteContext,
  MutationProps<null, UseRelationshipLinksReorderPayload>
>

export function useRelationshipLinksReorderMutation(
  options: UseRelationshipLinksReorderProps,
): UseMutationResult<null, HTTPError, UseRelationshipLinksReorderPayload> {
  const { tableSlug, relationshipId, ...mutationOptions } = options
  return useMutation<null, HTTPError, UseRelationshipLinksReorderPayload>({
    ...mutationOptions,
    mutationFn: async function (
      payload: UseRelationshipLinksReorderPayload,
    ): Promise<null> {
      const route = apiPath`/tables/${tableSlug}/relationships/${relationshipId}/links/reorder`
      return request<null>(route, {
        method: 'PATCH',
        body: JSON.stringify({ items: payload.items }),
      })
    },
  })
}
