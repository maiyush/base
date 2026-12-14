import { CheckIcon, FileXIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import { Spinner } from '#/components/ui/spinner'
import type { AutoSaveStatus } from '#/hooks/use-auto-save'
import { m } from '#/paraglide/messages.js'

type AutoSaveStatusProps = {
  readonly status: AutoSaveStatus
  readonly lastSavedAt: Date | null
  /** Record not created yet. Without this, an existing one being edited was "Novo". */
  readonly isNew?: boolean
}

function formatElapsed(date: Date | null, now: number): string {
  if (!date) return ''
  const seconds = Math.floor((now - date.getTime()) / 1000)
  if (seconds < 5) return m.kit_auto_save_just_now()
  if (seconds < 60) return m.kit_auto_save_seconds_ago({ count: seconds })
  const minutes = Math.floor(seconds / 60)
  return m.kit_auto_save_minutes_ago({ count: minutes })
}

export function AutoSaveStatusIndicator({
  status,
  lastSavedAt,
  isNew = true,
}: AutoSaveStatusProps): React.JSX.Element {
  const [now, setNow] = React.useState<number>(() => Date.now())

  React.useEffect((): (() => void) => {
    if (status !== 'saved' && status !== 'draft') return (): void => {}
    const interval = setInterval((): void => setNow(Date.now()), 5_000)
    return (): void => clearInterval(interval)
  }, [status])

  if (status === 'idle') {
    let label = m.kit_auto_save_no_changes()
    if (isNew) label = m.common_new_record()
    return <span className="text-xs text-muted-foreground">{label}</span>
  }

  // A saved draft is saved too: the "Rascunho" badge beside it already says the state,
  // and the missing required notice showed with everything filled.
  const saved = (
    <span className="text-xs text-muted-foreground flex items-center gap-1">
      <CheckIcon className="size-3 text-success" />
      {m.kit_auto_save_status_saved({ value: formatElapsed(lastSavedAt, now) })}
    </span>
  )

  const BY_STATUS: Record<
    Exclude<AutoSaveStatus, 'idle'>,
    React.JSX.Element
  > = {
    saving: (
      <span className="text-xs text-muted-foreground flex items-center gap-1">
        <Spinner className="size-3" />
        {m.common_saving()}
      </span>
    ),
    saved,
    draft: saved,
    unsaved: (
      <span className="text-xs text-warning-text flex items-center gap-1">
        <WarningCircleIcon className="size-3" />
        {m.kit_auto_save_status_unsaved_changes()}
      </span>
    ),
    incomplete: (
      <span className="text-xs text-warning-text flex items-center gap-1">
        <FileXIcon className="size-3" />
        {m.kit_auto_save_status_draft_required_fields_missing()}
      </span>
    ),
    error: (
      <span className="text-xs text-destructive flex items-center gap-1">
        <WarningCircleIcon className="size-3" />
        {m.kit_auto_save_status_save_failed()}
      </span>
    ),
  }

  return BY_STATUS[status]
}
