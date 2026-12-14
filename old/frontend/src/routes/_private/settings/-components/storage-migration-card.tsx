import {
  ArrowsLeftRightIcon,
  CheckCircleIcon,
  PlayIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogMedia,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import { Spinner } from '#/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useStorageMigrationSocket } from '#/hooks/use-storage-migration-socket'
import {
  useStorageMigrationCleanupMutation,
  useStorageMigrationStartMutation,
} from '#/integrations/tanstack-query/mutations/storage'
import { storageMigrationStatusQueryOptions } from '#/integrations/tanstack-query/queries/storage'
import type { DialogHandle } from '#/lib/dialog-handle'
import { createDialogHandle } from '#/lib/dialog-handle'
import { writeFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'

const rootApi = getRouteApi('__root__')

function driverLabel(driver: 'local' | 's3'): string {
  if (driver === 'local') return m.settings_storage_driver_local()
  return 'Amazon S3'
}

function formatPercent(processed: number, total: number): number {
  if (total === 0) return 100
  return Math.min(100, Math.round((processed / total) * 100))
}

function formatEta(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return m.common_not_provided()
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}m ${rest}s`
}

export function StorageMigrationCard(): React.JSX.Element | null {
  const { baseUrl } = rootApi.useLoaderData()
  const status = useQuery(storageMigrationStatusQueryOptions())

  // Each request remounts the modal (`key`) and opens it through the handle.
  const progress = useRequestedTarget<null, DialogHandle>(createDialogHandle)
  const { request: requestProgress } = progress
  const openProgress = (): void => requestProgress(null)

  const filesOnPrevious =
    status.data?.by_location[status.data.previous_driver] ?? 0
  const failedCount = status.data?.by_status.failed ?? 0
  const migrationInProgress = status.data?.migration_in_progress ?? false
  const canCleanup = status.data?.can_cleanup ?? false

  const showBanner = filesOnPrevious > 0 || failedCount > 0
  const showCleanupCard = !showBanner && canCleanup

  // A migration in progress opens the modal, even after reloading the page.
  React.useEffect(() => {
    if (migrationInProgress) requestProgress(null)
  }, [migrationInProgress, requestProgress])

  const migrationKey = queryKeys.storageMigration.all
  const start = useStorageMigrationStartMutation(
    writeFeedback(
      migrationKey,
      (data) => [
        m.feedback_storage_migration_card_migration_started(),
        m.feedback_storage_migration_card_files_queued({
          queued_count: data.queued_count,
          job_id: data.job_id,
        }),
      ],
      m.feedback_storage_migration_card_error_starting_migration(),
      openProgress,
    ),
  )

  const cleanup = useStorageMigrationCleanupMutation(
    writeFeedback(
      migrationKey,
      (data) => [
        m.feedback_storage_migration_card_cleanup_started(),
        m.feedback_storage_migration_card_files_being_removed({
          queued_count: data.queued_count,
        }),
      ],
      m.feedback_storage_migration_card_error_starting_cleanup(),
      openProgress,
    ),
  )

  if (status.isLoading || !status.data) return null

  return (
    <>
      {showBanner && (
        <Alert className="mb-4">
          <ArrowsLeftRightIcon />
          <AlertTitle>
            {filesOnPrevious > 0 &&
              m.settings_storage_migration_card_files_still_on_driver({
                filesOnPrevious,
                value: driverLabel(status.data.previous_driver),
              })}
            {filesOnPrevious <= 0 &&
              m.settings_storage_migration_card_files_failed_last_migration({
                failedCount,
              })}
          </AlertTitle>
          <AlertDescription>
            <div className="flex items-center justify-between flex-wrap gap-2 mt-2">
              <div className="text-sm">
                {m.settings_storage_migration_card_current_driver()}{' '}
                <Badge variant="secondary">
                  {driverLabel(status.data.current_driver)}
                </Badge>
              </div>
              <div className="flex gap-2">
                {failedCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={migrationInProgress || start.isPending}
                    onClick={() => start.mutate({ retry_failed_only: true })}
                  >
                    {start.isPending && <Spinner data-icon="inline-start" />}
                    {m.settings_storage_migration_card_try_again()}
                    {failedCount})
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={
                    migrationInProgress ||
                    start.isPending ||
                    filesOnPrevious === 0
                  }
                  onClick={() => start.mutate({})}
                >
                  {start.isPending && <Spinner data-icon="inline-start" />}
                  {!start.isPending && <PlayIcon data-icon="inline-start" />}
                  {m.settings_storage_migration_card_migrate_now()}
                </Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {showCleanupCard && (
        <Card className="mb-4 border-warning/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircleIcon className="size-4 text-success" />
              {m.settings_storage_migration_card_migration_completed()}
            </CardTitle>
            <CardDescription>
              {m.settings_storage_migration_card_all_files_driver_free_space({
                value: driverLabel(status.data.current_driver),
                value2: driverLabel(status.data.previous_driver),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConfirmDialog
              render={
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={migrationInProgress || cleanup.isPending}
                >
                  <TrashIcon data-icon="inline-start" />
                  {m.settings_storage_migration_card_clean_old_driver()}
                </Button>
              }
              isPending={cleanup.isPending}
              onConfirm={(close) =>
                cleanup.mutate(undefined, { onSuccess: close })
              }
            >
              <ConfirmDialogHeader>
                <ConfirmDialogMedia>
                  <TrashIcon />
                </ConfirmDialogMedia>
                <ConfirmDialogTitle>
                  {m.settings_storage_migration_card_confirm_cleanup()}
                </ConfirmDialogTitle>
                <ConfirmDialogDescription>
                  {m.settings_storage_migration_card_action_permanently_removes(
                    { value: driverLabel(status.data.previous_driver) },
                  )}
                </ConfirmDialogDescription>
              </ConfirmDialogHeader>
              <ConfirmDialogFooter>
                <ConfirmDialogCancel />
                <ConfirmDialogConfirm>
                  {m.common_confirm()}
                </ConfirmDialogConfirm>
              </ConfirmDialogFooter>
            </ConfirmDialog>
          </CardContent>
        </Card>
      )}

      <StorageMigrationProgressModal
        key={progress.target?.nonce ?? 0}
        handle={progress.handle}
        baseUrl={baseUrl}
        active={migrationInProgress}
      />
    </>
  )
}

type ProgressModalProps = {
  readonly baseUrl: string
  readonly active: boolean
  /**
   * Who opens it: there is no user click nor trigger in the tree (zero hidden
   * button). See `createDialogHandle` in `lib/dialog-handle`.
   */
  readonly handle: DialogHandle
}

function StorageMigrationProgressModal({
  handle,
  baseUrl,
  active,
}: ProgressModalProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent className="sm:max-w-2xl">
        <StorageMigrationProgressBody
          baseUrl={baseUrl}
          active={active}
        />
      </DialogContent>
    </Dialog>
  )
}

function StorageMigrationProgressBody({
  baseUrl,
  active,
}: {
  readonly baseUrl: string
  readonly active: boolean
}): React.JSX.Element {
  const ws = useStorageMigrationSocket(baseUrl, true)
  const start = useStorageMigrationStartMutation()

  const total = ws.progress?.total ?? 0
  const processed = ws.progress?.processed ?? 0
  const percent = formatPercent(processed, total)

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>
          {m.settings_storage_migration_card_file_migration_progress()}
        </DialogTitle>
        <DialogDescription>
          {m.settings_storage_migration_card_follow_progress_real_time_close()}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <Progress value={percent}>
          <div className="flex justify-between text-sm">
            <ProgressLabel className="font-normal">
              {m.settings_storage_migration_card_files({ processed, total })}
            </ProgressLabel>
            <ProgressValue className="text-foreground" />
          </div>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>

        <DescriptionList className="grid-cols-1 gap-3 sm:grid-cols-3 [&_dt]:font-normal [&_dt]:text-muted-foreground">
          <DescriptionItem label={m.settings_storage_migration_card_current()}>
            <span className="block truncate">
              {ws.progress?.current_filename ?? m.common_not_provided()}
            </span>
          </DescriptionItem>
          <DescriptionItem
            label={m.settings_storage_migration_card_failures_2()}
          >
            {ws.progress?.failed_count ?? 0}
          </DescriptionItem>
          <DescriptionItem label="ETA">
            {formatEta(ws.progress?.eta_seconds ?? null)}
          </DescriptionItem>
        </DescriptionList>

        {ws.failures.length > 0 && (
          <div className="border rounded">
            <div className="p-2 text-sm font-medium bg-muted/50">
              {m.settings_storage_migration_card_failures({
                count: ws.failures.length,
              })}
            </div>
            <div className="max-h-48 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {m.settings_storage_migration_card_file()}
                    </TableHead>
                    <TableHead>
                      {m.settings_storage_migration_card_error()}
                    </TableHead>
                    <TableHead className="w-12">
                      {m.settings_storage_migration_card_att()}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ws.failures.map((f) => (
                    <TableRow key={f._id}>
                      <TableCell className="text-xs truncate max-w-40">
                        {f.filename}
                      </TableCell>
                      <TableCell className="text-xs text-destructive">
                        {f.error}
                      </TableCell>
                      <TableCell className="text-xs">{f.attempts}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="p-2 border-t flex justify-end">
              <Button
                size="sm"
                variant="outline"
                disabled={start.isPending || active}
                onClick={() => start.mutate({ retry_failed_only: true })}
              >
                {start.isPending && <Spinner data-icon="inline-start" />}
                {!start.isPending && (
                  <WarningCircleIcon data-icon="inline-start" />
                )}
                {m.common_try_again()}
              </Button>
            </div>
          </div>
        )}

        {ws.lastCompleted && (
          <Alert>
            <CheckCircleIcon />
            <AlertTitle>
              {m.settings_storage_migration_card_completed()}
            </AlertTitle>
            <AlertDescription>
              {m.settings_storage_migration_card_success_failure({
                succeeded: ws.lastCompleted.succeeded,
                failed: ws.lastCompleted.failed,
                value: Math.round(ws.lastCompleted.duration_ms / 1000),
              })}
            </AlertDescription>
          </Alert>
        )}

        {ws.lastError && (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>
              {m.settings_storage_migration_card_job_error()}
            </AlertTitle>
            <AlertDescription>{ws.lastError.message}</AlertDescription>
          </Alert>
        )}
      </div>

      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>
          {m.common_close()}
        </DialogClose>
      </DialogFooter>
    </React.Fragment>
  )
}
