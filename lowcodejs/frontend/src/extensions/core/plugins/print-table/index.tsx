import { PrinterIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

type Props = {
  /** Table in focus. Received via the `<ExtensionSlot id="table.actions">` context. */
  table?: WorkspaceTableShowResponse
}

export default function PrintTablePlugin({ table }: Props): React.JSX.Element {
  let label: string = m.tables_print()
  if (table) label = m.tables_print_named({ name: table.name })

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shadow-none"
            onClick={() => window.print()}
            data-testid="plugin-print-table"
          />
        }
      >
        <PrinterIcon />
        <span className="sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
