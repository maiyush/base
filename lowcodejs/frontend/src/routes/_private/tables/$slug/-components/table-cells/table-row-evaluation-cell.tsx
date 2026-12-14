import { StarIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { useRowUpdateEvaluationMutation } from '#/integrations/tanstack-query/mutations/row'
import { cn } from '#/lib/cn'
import { FIELD_TYPE } from '#/lib/entity'
import { formatRating } from '#/lib/i18n'
import { readField } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowEvaluationPayload,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { useRowVote } from './table-row-reaction-cell'

type TableRowEvaluationCellProps = {
  readonly disabled?: boolean
  readonly className?: string
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly tableSlug: string
}

const MAX_RATING = 5

export function TableRowEvaluationCell({
  disabled: disabledProp = false,
  className,
  row,
  field,
  tableSlug,
}: TableRowEvaluationCellProps): React.JSX.Element {
  // The cell only draws an EVALUATION field: the reader returns the summary or zeros.
  const summary = readField(row, { ...field, type: FIELD_TYPE.EVALUATION })
  const average = summary._average ?? 0
  const userValue = summary._userValue ?? null

  const [hoverRating, setHoverRating] = React.useState(0)

  const vote = useRowVote<WorkspaceRowEvaluationPayload>(
    tableSlug,
    m.rows_evaluation_error(),
  )
  const evaluation = useRowUpdateEvaluationMutation(vote.options)
  const canEvaluate = vote.canVote
  const disabled = disabledProp || !canEvaluate || evaluation.isPending

  // The hover rules over the vote: it is the preview of the rating the click will save.
  const displayRating = hoverRating || userValue || 0

  return (
    <div
      data-slot="table-row-evaluation-cell"
      data-testid="evaluation-cell"
      className={cn('flex items-center gap-2', className)}
    >
      <div className="flex items-center gap-1">
        {Array.from({ length: MAX_RATING }, (_, index) => {
          const value = index + 1
          const isFilled = value <= displayRating

          return (
            <Button
              aria-label={m.tables_table_row_evaluation_cell_rate_score({
                value,
              })}
              size="icon-sm"
              variant="ghost"
              key={index}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                evaluation.mutate({
                  tableSlug,
                  rowId: row._id,
                  field: field.slug,
                  value,
                })
              }}
              onMouseEnter={() => {
                if (!disabled) setHoverRating(value)
              }}
              onMouseLeave={() => setHoverRating(0)}
              disabled={disabled}
              className="rounded-sm hover:scale-110"
            >
              <StarIcon
                className={cn(
                  'transition-colors',
                  // Theme tokens: `warning` lights the star and the empty one
                  // inherits the secondary text gray in both themes.
                  isFilled && 'fill-warning text-warning',
                  !isFilled &&
                    'fill-none text-muted-foreground/40 hover:text-warning',
                )}
              />
            </Button>
          )
        })}
      </div>

      <span className="text-sm font-medium text-muted-foreground">
        {formatRating(average)}
      </span>
    </div>
  )
}
