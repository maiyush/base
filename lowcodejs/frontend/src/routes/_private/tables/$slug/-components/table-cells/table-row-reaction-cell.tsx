import { ThumbsDownIcon, ThumbsUpIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import type { UseMutationOptions } from '@tanstack/react-query'

import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { useSingleFlight } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useRowUpdateReactionMutation } from '#/integrations/tanstack-query/mutations/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { FIELD_TYPE, REACTION_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { readField } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  ValueOf,
  WorkspaceFieldShowResponse,
  WorkspaceRowReactionPayload,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type TableRowReactionCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly tableSlug: string
}

export function TableRowReactionCell({
  field,
  row,
  tableSlug,
}: TableRowReactionCellProps): React.JSX.Element {
  // The cell only draws a REACTION field: the reader returns the summary or zeros.
  const summary = readField(row, { ...field, type: FIELD_TYPE.REACTION })
  const likeCount = summary._likeCount ?? 0
  const unlikeCount = summary._unlikeCount ?? 0
  const userLike = summary._userReaction === REACTION_TYPE.LIKE
  const userUnlike = summary._userReaction === REACTION_TYPE.UNLIKE

  const vote = useRowVote<WorkspaceRowReactionPayload>(
    tableSlug,
    m.rows_reaction_error(),
  )
  const reaction = useRowUpdateReactionMutation(vote.options)
  const canReact = vote.canVote
  // `isPending` holds the double click, which sent two POSTs.
  const disabled = !canReact || reaction.isPending

  // Reacting again undoes the reaction: the second POST of a double click canceled
  // the first.
  const singleFlight = useSingleFlight()
  function react(type: ValueOf<typeof REACTION_TYPE>): void {
    singleFlight((release) => {
      reaction.mutate(
        { tableSlug, rowId: row._id, field: field.slug, type },
        { onSettled: release },
      )
    })
  }

  // The group mirrors the saved reaction: the value comes from the server, and the
  // click only asks for the switch (the mutation invalidates and the value comes back through props).
  let pressed: Array<string> = []
  if (userLike) pressed = [REACTION_TYPE.LIKE]
  if (userUnlike) pressed = [REACTION_TYPE.UNLIKE]

  return (
    <ToggleGroup
      data-slot="table-row-reaction-cell"
      data-testid="reaction-cell"
      aria-label={m.tables_table_row_reaction_cell_reaction()}
      size="sm"
      className="gap-1"
      value={pressed}
      disabled={disabled}
    >
      <ToggleGroupItem
        value={REACTION_TYPE.LIKE}
        aria-label={m.tables_table_row_reaction_cell_like({ likeCount })}
        className="cursor-pointer rounded-md px-2"
        onClick={(e) => {
          e.stopPropagation()
          react(REACTION_TYPE.LIKE)
        }}
      >
        {/* The checked item gets `data-pressed`: the icon fills by it. */}
        <ThumbsUpIcon
          data-icon="inline-start"
          className="in-data-pressed:fill-primary in-data-pressed:text-primary"
        />
        <span className="font-medium">{likeCount}</span>
      </ToggleGroupItem>

      <ToggleGroupItem
        value={REACTION_TYPE.UNLIKE}
        aria-label={m.tables_table_row_reaction_cell_dislike({ unlikeCount })}
        className="cursor-pointer rounded-md px-2"
        onClick={(e) => {
          e.stopPropagation()
          react(REACTION_TYPE.UNLIKE)
        }}
      >
        <ThumbsDownIcon
          data-icon="inline-start"
          className="in-data-pressed:fill-destructive in-data-pressed:text-destructive"
        />
        <span className="font-medium">{unlikeCount}</span>
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

type UseRowVoteResult<TPayload> = {
  readonly canVote: boolean
  readonly options: Omit<
    UseMutationOptions<WorkspaceRowShowResponse, HTTPError, TPayload>,
    'mutationFn'
  >
}

/**
 * What evaluating and reacting share: the API requires UPDATE_ROW (whoever only views does not get an
 * active button that always fails; the table is already in the cache of the screen drawing the
 * cell) and, after the vote, the row is read again.
 */
export function useRowVote<TPayload>(
  tableSlug: string,
  errorContext: string,
): UseRowVoteResult<TPayload> {
  const table = useQuery(tableQueryOptions(tableSlug))
  const canVote = useTablePermission(table.data).can('UPDATE_ROW')

  return {
    canVote,
    options: {
      // The count and the person vote come from the server, inside the row: without
      // invalidating, the click saved and the cell kept showing the old number.
      // Through the table `.all` because list, detail and by-slug keep the row.
      async onSuccess(
        _data,
        _variables,
        _onMutateResult,
        { client },
      ): Promise<void> {
        await invalidateResources(client, [['rows', tableSlug]])
      },
      onError(error): void {
        handleApiError(error, { context: errorContext })
      },
    },
  }
}
