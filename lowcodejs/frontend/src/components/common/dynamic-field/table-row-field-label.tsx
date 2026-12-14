import { QuestionIcon } from '@phosphor-icons/react'

import { Button } from '#/components/ui/button'
import { FieldLabel, FieldRequiredMark } from '#/components/ui/field'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

type TableRowFieldLabelProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly htmlFor?: string
  /** For the control `htmlFor` does not reach (rich editor). */
  readonly id?: string
  readonly className?: string
}

export function TableRowFieldLabel({
  field,
  htmlFor,
  id,
  className,
}: TableRowFieldLabelProps): React.JSX.Element {
  const tip = field.tip?.trim()
  const displayLabel = resolveFieldLabel(field, 'form')

  return (
    <div className="flex items-center justify-between gap-2">
      <FieldLabel
        id={id}
        htmlFor={htmlFor}
        className={className}
      >
        {displayLabel}
        {field.required && <FieldRequiredMark />}
      </FieldLabel>

      {tip && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={m.rows_table_row_field_label_hint({ displayLabel })}
                className="size-5 rounded-sm text-muted-foreground hover:bg-transparent hover:text-foreground"
              />
            }
          >
            <QuestionIcon />
          </TooltipTrigger>
          <TooltipContent
            side="top"
            align="end"
            sideOffset={6}
            className="max-w-72 whitespace-normal text-left leading-relaxed"
          >
            {tip}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
