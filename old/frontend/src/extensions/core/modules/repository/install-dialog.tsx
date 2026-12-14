import { CheckCircleIcon, TableIcon, WarningIcon } from '@phosphor-icons/react'
import { Link, getRouteApi } from '@tanstack/react-router'
import * as React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button, buttonVariants } from '#/components/ui/button'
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
import { useImportElapsed } from '#/hooks/use-import-elapsed'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useTableImportSocket } from '#/hooks/use-table-import-socket'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useRepositoryInstallMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { handleApiError } from '#/lib/handle-api-error'
import { importBar } from '#/lib/import-progress'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import type { RepositoryApp } from './apps'

const rootApi = getRouteApi('__root__')

type InstallDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  { app: RepositoryApp }
>

export function InstallDialog({
  ref,
  app,
  ...rest
}: InstallDialogProps): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent className="sm:max-w-lg">
        <InstallDialogBody app={app} />
      </DialogContent>
    </Dialog>
  )
}

function InstallDialogBody({ app }: { app: RepositoryApp }): React.JSX.Element {
  const { closeRef } = useDismissableDialog()
  const { baseUrl } = rootApi.useLoaderData()

  const [jobId, setJobId] = React.useState<string | null>(null)

  const install = useRepositoryInstallMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      // Installing creates tables and menu items: both lists went stale.
      await invalidateResources(client, [['tables'], ['menus']])
    },
  })
  // Same bar as the importer: installing **is** an import, and a second
  // calculation of the same progress would silently diverge.
  const ws = useTableImportSocket(baseUrl, jobId)

  const started = jobId !== null
  const failed = install.isError || ws.error !== null
  const result = install.data ?? null
  const done = !failed && result !== null

  function start(): void {
    const id = uuid()
    setJobId(id)
    install.mutate(
      { appId: app.id, jobId: id },
      {
        onSuccess: () =>
          toast.success(
            m.repository_install_dialog_installed({ name: app.name }),
          ),
        onError: (error) =>
          handleApiError(error, {
            context: m.feedback_install_dialog_failed_install({
              name: app.name,
            }),
          }),
      },
    )
  }

  // Stopwatch that feeds the bar time floor. Stops when it completes.
  const elapsed = useImportElapsed(
    jobId,
    !install.isSuccess && !install.isError,
  )

  const { percent, label } = importBar(elapsed, ws.progress, done)

  let closeLabel: string = m.common_cancel()
  if (started) closeLabel = m.common_close()
  if (done) closeLabel = m.repository_install_finish()

  const renamed = result?.renamed ?? []

  // The question only applies before starting; afterwards the title says the state.
  let title: string = m.repository_install_confirm_title({ name: app.name })
  if (started) title = m.repository_install_running_title({ name: app.name })
  if (failed) title = m.repository_install_failed_title({ name: app.name })
  if (done) title = m.repository_install_done_title({ name: app.name })

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {!started && m.repository_install_dialog_tables_below_created()}
          {started &&
            !done &&
            !failed &&
            m.repository_install_dialog_installing_app_do_not_close()}
          {failed && m.repository_install_dialog_installation_not_completed()}
          {done && m.repository_install_dialog_ready_use({ name: app.name })}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        {!started && (
          <React.Fragment>
            {app.tables.length > 0 && (
              <ul className="grid gap-2">
                {app.tables.map((table) => (
                  <li
                    key={table}
                    className="flex items-center gap-2 text-sm"
                  >
                    <TableIcon className="size-4 text-muted-foreground" />
                    {table}
                  </li>
                ))}
              </ul>
            )}
            <Alert>
              <WarningIcon />
              <AlertDescription className="text-xs">
                {m.repository_install_dialog_if_table_same_name_already()}{' '}
                <strong className="font-medium">
                  {m.repository_install_dialog_contacts_2()}
                </strong>
                {m.repository_install_dialog_nothing_already_system_overwritten()}
              </AlertDescription>
            </Alert>
          </React.Fragment>
        )}

        {started && !done && !failed && (
          <Progress
            value={percent}
            className="gap-2"
          >
            <div className="flex items-center justify-between text-sm">
              <ProgressLabel className="text-muted-foreground font-normal">
                {label}
              </ProgressLabel>
              <ProgressValue className="font-mono text-xs text-foreground" />
            </div>
            <ProgressTrack>
              <ProgressIndicator className="duration-200" />
            </ProgressTrack>
            {ws.progress && ws.progress.total > 0 && (
              <p className="text-xs text-muted-foreground">
                {ws.progress.processed} {m.repository_install_dialog_of()}{' '}
                {ws.progress.total} {m.repository_install_dialog_records()}
                {ws.progress.current_table && ` · ${ws.progress.current_table}`}
              </p>
            )}
          </Progress>
        )}

        {failed && (
          <Alert variant="destructive">
            <AlertDescription>
              {ws.error?.message ??
                m.repository_install_dialog_could_not_install_app_try()}
            </AlertDescription>
          </Alert>
        )}

        {done && (
          <div className="grid gap-3">
            <Alert variant="success">
              <CheckCircleIcon />
              <AlertDescription>
                {m.repository_install_dialog_tables_created({
                  count: result.tables.length,
                })}
              </AlertDescription>
            </Alert>

            {/* A shortcut to what was just created: without it the person closed the
                dialog and looked for the tables in the list. */}
            <ul className="grid gap-1 text-sm">
              {result.tables.map((table) => (
                <li key={table.tableId}>
                  <Link
                    to="/tables/$slug"
                    params={{ slug: table.slug }}
                    className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline"
                  >
                    <TableIcon className="size-4" />
                    {table.name}
                  </Link>
                </li>
              ))}
            </ul>

            {renamed.length > 0 && (
              <Alert>
                <AlertTitle className="text-xs">
                  {m.repository_install_dialog_renamed_so_not_overwrite_what()}
                </AlertTitle>
                <AlertDescription className="text-xs">
                  <ul className="grid gap-0.5">
                    {renamed.map((item) => (
                      <li key={item.to}>
                        {item.from} → <strong>{item.to}</strong>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </div>

      <DialogFooter>
        {!started && (
          <Button
            type="button"
            onClick={start}
          >
            {m.repository_install_dialog_install()}
          </Button>
        )}
        {done && (
          <Link
            to="/tables"
            className={buttonVariants()}
            data-slot="button"
          >
            {m.repository_install_dialog_open_tables()}
          </Link>
        )}
        <DialogClose
          render={
            <Button
              ref={closeRef}
              variant="outline"
              type="button"
            >
              {closeLabel}
            </Button>
          }
        />
      </DialogFooter>
    </React.Fragment>
  )
}
