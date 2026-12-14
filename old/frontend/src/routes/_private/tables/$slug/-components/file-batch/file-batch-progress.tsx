import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import { ScrollArea } from '#/components/ui/scroll-area'
import { progressPercent } from '#/lib/progress'
import { m } from '#/paraglide/messages.js'
import type { RowFileBatchFailure } from '@lowcodejs/shared'

/**
 * The batch bar and the list of failed files.
 *
 * `ProgressValue` divides the value by 100, so the percentage comes already computed —
 * passing `processed`/`total` would draw the right bar and write the wrong
 * label.
 */
export function FileBatchProgress({
  processed,
  total,
  errors,
  failures,
  isDone,
}: {
  readonly processed: number
  readonly total: number
  readonly errors: number
  readonly failures: ReadonlyArray<RowFileBatchFailure>
  readonly isDone: boolean
}): React.JSX.Element {
  const percent = progressPercent(processed, total)

  return (
    <div className="flex flex-col gap-3">
      <Progress value={percent}>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {processed} {m.rows_file_batch_progress_of()}{' '}
            {m.rows_file_batch_progress_files({ count: total })}
          </span>
          <ProgressValue />
        </div>
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </Progress>

      {isDone && errors === 0 && (
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircleIcon className="size-4" />
          {m.rows_file_batch_progress_all_records_were_created()}
        </p>
      )}

      {failures.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="inline-flex items-center gap-2 text-sm font-medium">
            <WarningCircleIcon className="size-4 text-destructive" />
            {m.rows_file_batch_progress_files_failed({ count: errors })}
          </p>
          {/* `max-h` goes on the viewport: on the Root it limits the box, but the
              viewport (`size-full`) grows with the list and does not scroll. */}
          <ScrollArea className="rounded-md border max-h-40">
            <ul className="divide-y">
              {failures.map((failure, index) => (
                <li
                  // `name` collides: two files with the same name in different folders
                  // of the same `.zip` produce the same key. The list is immutable
                  // (it comes ready from the server), so the index is stable here.
                  key={`${index}:${failure.name}`}
                  className="px-3 py-2 text-sm"
                >
                  <span className="font-medium">{failure.name}</span>
                  <span className="block text-muted-foreground">
                    {failure.reason}
                  </span>
                </li>
              ))}
            </ul>
          </ScrollArea>
          {errors > failures.length && (
            <p className="text-xs text-muted-foreground">
              {m.rows_file_batch_progress_showing_failures({
                count: failures.length,
                errors,
              })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
