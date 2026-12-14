import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import type { DialogHandle } from '#/lib/dialog-handle'
import { importBar } from '#/lib/import-progress'
import type {
  TableImportCompleted,
  TableImportProgress,
} from '#/lib/import-progress'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { importSummary } from './import-section-file'

/** Live progress label/value pair. */
const LIVE_ITEM =
  'min-w-0 gap-0 [&>dt]:font-normal [&>dt]:text-muted-foreground'

type ImportProgressModalProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    onClose: () => void
    /** The close button, for whoever closes the modal without a user click. */
    closeRef: React.RefObject<HTMLButtonElement | null>
    /** Elapsed time (ms) since the start; feeds the bar floor. */
    elapsed: number
    progress: TableImportProgress | null
    wsError: string | null
    result: Omit<TableImportCompleted, 'job_id'> | null
    hardError: boolean
    /** Who opens it without a click (import start). See `lib/dialog-handle`. */
    handle?: DialogHandle
  }
>

export function ImportProgressModal({
  ref,
  closeRef,
  onClose,
  elapsed,
  progress,
  wsError,
  result,
  hardError,
  handle,
  ...rest
}: ImportProgressModalProps): React.JSX.Element {
  const failed = hardError || wsError !== null
  const done = !failed && result !== null

  const { percent, label } = importBar(elapsed, progress, done)

  let dismissVariant: 'default' | 'ghost' = 'ghost'
  if (done || failed) dismissVariant = 'default'

  // Real record count (when there is volume and the WebSocket is delivering).
  const showLiveRows =
    !done && !failed && progress !== null && progress.total > 0

  return (
    <Dialog
      handle={handle}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      {/* With `handle` and without `render` there is no trigger: no bare button. */}
      {(!handle || rest.render) && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {done && m.import_export_import_section_import_completed()}
            {!done && failed && m.import_export_import_section_import_failed()}
            {!done &&
              !failed &&
              m.import_export_import_section_importing_table_s()}
          </DialogTitle>
          <DialogDescription>
            {done &&
              m.import_export_import_section_data_imported_successfully()}
            {!done &&
              failed &&
              m.import_export_import_section_import_not_completed()}
            {!done &&
              !failed &&
              m.import_export_import_section_take_few_seconds_hide_window()}
          </DialogDescription>
        </DialogHeader>

        <div className="grid flex-1 auto-rows-min gap-6">
          {!failed && (
            <div className="flex flex-col gap-4">
              <Progress value={percent}>
                <div className="flex justify-between text-sm">
                  <ProgressLabel className="font-normal text-muted-foreground">
                    {label}
                  </ProgressLabel>
                  <ProgressValue className="text-foreground" />
                </div>
                <ProgressTrack>
                  <ProgressIndicator className="duration-700 ease-out" />
                </ProgressTrack>
              </Progress>

              {showLiveRows && progress && (
                <DescriptionList className="grid-cols-3 gap-3">
                  <DescriptionItem
                    label={m.import_export_import_section_records()}
                    className={LIVE_ITEM}
                  >
                    {progress.processed} / {progress.total}
                  </DescriptionItem>
                  <DescriptionItem
                    label={m.import_export_import_section_table()}
                    className={`${LIVE_ITEM} [&>dd]:truncate`}
                  >
                    {progress.current_table ?? m.common_not_provided()}
                  </DescriptionItem>
                  <DescriptionItem
                    label={m.import_export_import_section_failures()}
                    className={LIVE_ITEM}
                  >
                    {progress.failed}
                  </DescriptionItem>
                </DescriptionList>
              )}

              {done && result && (
                <Alert variant="success">
                  <CheckCircleIcon />
                  <AlertDescription>
                    {m.import_export_import_section_imported({
                      value: importSummary(result),
                    })}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {failed && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertDescription>
                {wsError ??
                  m.import_export_import_section_internal_error_while_importing_no()}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <DialogClose
            render={
              <Button
                ref={closeRef}
                variant={dismissVariant}
                onClick={onClose}
              />
            }
          >
            {(done || failed) && m.common_close()}
            {!(done || failed) && m.import_export_import_section_hide()}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
