import {
  ArrowCounterClockwiseIcon,
  DownloadIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Spinner } from '#/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useRowFileVersionCreateMutation,
  useRowFileVersionRestoreMutation,
} from '#/integrations/tanstack-query/mutations/row'
import {
  rowFileVersionsQueryOptions,
  rowHistoryQueryOptions,
} from '#/integrations/tanstack-query/queries/row'
import type { DialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { formatDateShort } from '#/lib/i18n'
import { LOGGER_ACTION_LABEL } from '#/lib/labels'
import { downloadStorage } from '#/lib/storage-url'
import { uploadFileMultipart } from '#/lib/upload-transport'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

/** The item whose history opened: the row and the file field. */
export type FilesHistoryTarget = {
  readonly rowId: string
  readonly name: string
  /** The FILE field; without it there is only the changes tab. */
  readonly fileFieldId: string | null
}

type FilesHistoryDialogProps = {
  readonly handle: DialogHandle
  readonly slug: string
  readonly target: FilesHistoryTarget | null
  readonly canUpdate: boolean
}

/**
 * "Histórico de versões" of the item: the versions of the file (send a new
 * one, download, restore) and the changes of the row, from the audit.
 */
export function FilesHistoryDialog({
  handle,
  slug,
  target,
  canUpdate,
}: FilesHistoryDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-2xl"
        data-testid="files-history-dialog"
      >
        <DialogHeader>
          <DialogTitle className="truncate">
            {m.tables_files_version_history()}
          </DialogTitle>
          <DialogDescription>{target?.name ?? ''}</DialogDescription>
        </DialogHeader>
        {target && (
          <FilesHistoryBody
            slug={slug}
            target={target}
            canUpdate={canUpdate}
          />
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {m.common_close()}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function FilesHistoryBody({
  slug,
  target,
  canUpdate,
}: {
  readonly slug: string
  readonly target: FilesHistoryTarget
  readonly canUpdate: boolean
}): React.JSX.Element {
  let defaultTab = 'changes'
  if (target.fileFieldId) defaultTab = 'versions'

  return (
    <Tabs
      defaultValue={defaultTab}
      className="px-4 py-2"
    >
      <TabsList className="w-full">
        {target.fileFieldId && (
          <TabsTrigger value="versions">
            {m.tables_files_file_versions()}
          </TabsTrigger>
        )}
        <TabsTrigger value="changes">{m.tables_files_changes()}</TabsTrigger>
      </TabsList>
      {target.fileFieldId && (
        <TabsContent value="versions">
          <FileVersionsPanel
            slug={slug}
            rowId={target.rowId}
            fieldId={target.fileFieldId}
            canUpdate={canUpdate}
          />
        </TabsContent>
      )}
      <TabsContent value="changes">
        <ChangesPanel
          slug={slug}
          rowId={target.rowId}
        />
      </TabsContent>
    </Tabs>
  )
}

function FileVersionsPanel({
  slug,
  rowId,
  fieldId,
  canUpdate,
}: {
  readonly slug: string
  readonly rowId: string
  readonly fieldId: string
  readonly canUpdate: boolean
}): React.JSX.Element {
  const versions = useQuery(rowFileVersionsQueryOptions(slug, rowId, fieldId))
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = React.useState(false)

  const create = useRowFileVersionCreateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['rows', slug]])
      toast.success(m.tables_files_version_sent())
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_sending_version() })
    },
  })
  const restore = useRowFileVersionRestoreMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['rows', slug]])
      toast.success(m.tables_files_version_restored())
    },
    onError(error) {
      handleApiError(error, {
        context: m.tables_files_error_restoring_version(),
      })
    },
  })

  /** Uploads the file through the usual multipart and swaps the field version. */
  async function sendVersion(file: File): Promise<void> {
    setUploading(true)
    try {
      const storage = await uploadFileMultipart(file)
      create.mutate({ slug, rowId, fieldId, storage: storage._id })
    } catch {
      toast.error(m.tables_files_could_not_send_file())
    } finally {
      setUploading(false)
    }
  }

  if (versions.status === 'pending') return <Spinner className="mx-auto my-6" />
  if (versions.status === 'error') {
    return (
      <p className="py-4 text-sm text-destructive">
        {m.tables_files_could_not_load_versions()}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 py-2">
      {canUpdate && (
        <div>
          <input
            ref={inputRef}
            type="file"
            hidden
            data-testid="files-version-input"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void sendVersion(file)
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={uploading || create.isPending}
            onClick={() => inputRef.current?.click()}
          >
            <UploadSimpleIcon data-icon="inline-start" />
            {m.tables_files_send_new_version()}
          </Button>
        </div>
      )}
      <ScrollArea className="max-h-80">
        <ul className="grid gap-1">
          {versions.data.current.map((storage) => (
            <VersionItem
              key={storage._id}
              storage={storage}
              when={null}
              author={null}
              current
            />
          ))}
          {versions.data.versions.map((version) => (
            <VersionItem
              key={version._id}
              storage={version.storage}
              when={version.createdAt}
              author={version.author?.name ?? null}
              current={false}
              onRestore={
                (canUpdate &&
                  ((): void =>
                    restore.mutate({
                      slug,
                      rowId,
                      fieldId,
                      versionId: version._id,
                    }))) ||
                undefined
              }
              restoring={restore.isPending}
            />
          ))}
        </ul>
        {versions.data.versions.length === 0 && (
          <p className="py-3 text-sm text-muted-foreground">
            {m.tables_files_no_previous_versions()}
          </p>
        )}
      </ScrollArea>
    </div>
  )
}

function VersionItem({
  storage,
  when,
  author,
  current,
  onRestore,
  restoring,
}: {
  readonly storage: WorkspaceFileShowResponse | null
  readonly when: string | null
  readonly author: string | null
  readonly current: boolean
  readonly onRestore?: () => void
  readonly restoring?: boolean
}): React.JSX.Element {
  const details: Array<string> = []
  if (when) details.push(formatDateShort(when))
  if (author) details.push(author)

  return (
    <li className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {storage?.originalName ?? m.tables_files_file_unavailable()}
        </p>
        {details.length > 0 && (
          <p className="text-xs text-muted-foreground">{details.join(' · ')}</p>
        )}
      </div>
      {current && (
        <Badge variant="secondary">{m.tables_files_current_version()}</Badge>
      )}
      {storage && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={m.tables_files_download_named({
            name: storage.originalName,
          })}
          onClick={() => void downloadStorage(storage)}
        >
          <DownloadIcon />
        </Button>
      )}
      {onRestore && storage && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={restoring}
          onClick={onRestore}
        >
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          {m.common_restore()}
        </Button>
      )}
    </li>
  )
}

function ChangesPanel({
  slug,
  rowId,
}: {
  readonly slug: string
  readonly rowId: string
}): React.JSX.Element {
  const history = useQuery(rowHistoryQueryOptions(slug, rowId))

  if (history.status === 'pending') return <Spinner className="mx-auto my-6" />
  if (history.status === 'error') {
    return (
      <p className="py-4 text-sm text-destructive">
        {m.tables_files_could_not_load_history()}
      </p>
    )
  }
  if (history.data.data.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        {m.tables_files_no_changes()}
      </p>
    )
  }

  return (
    <ScrollArea className="max-h-80 py-2">
      <ol className="grid gap-1">
        {history.data.data.map((log) => (
          <li
            key={log._id}
            className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
          >
            <span className="font-medium">
              {LOGGER_ACTION_LABEL[log.action]()}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {[log.user?.name, formatDateShort(log.createdAt)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ol>
    </ScrollArea>
  )
}
