import { DownloadIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { m } from '#/paraglide/messages.js'

type Props = {
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly isPending?: boolean
  readonly label?: string
  readonly testId?: string
}

export function ExportCsvButton({
  onClick,
  disabled,
  isPending,
  label = m.common_export(),
  testId = 'export-csv-btn',
}: Props): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled || isPending}
      data-testid={testId}
    >
      {isPending && <Spinner data-icon="inline-start" />}
      {!isPending && <DownloadIcon data-icon="inline-start" />}
      <span>{label}</span>
    </Button>
  )
}
