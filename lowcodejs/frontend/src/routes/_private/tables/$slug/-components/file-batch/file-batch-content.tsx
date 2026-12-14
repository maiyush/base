import { zodResolver } from '@hookform/resolvers/zod'
import { WarningCircleIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { FieldGroup } from '#/components/ui/field'
import { ItemGroup } from '#/components/ui/item'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { useRowFileBatchSocket } from '#/hooks/use-row-file-batch-socket'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { caughtMessage } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useRowFileBatchArchiveMutation,
  useRowFileBatchCommitMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { useStorageDeleteMutation } from '#/integrations/tanstack-query/mutations/storage'
import { rowFileBatchStatusQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import {
  ROW_FILE_BATCH_ARCHIVE_EXTENSION,
  ROW_FILE_BATCH_SETTLED,
} from '#/lib/constant'
import { settle } from '#/lib/detached'
import { ROW_FILE_BATCH_STATUS } from '#/lib/entity'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { FileBatchEntryRow } from './file-batch-entry-row'
import { FileBatchFieldSelect } from './file-batch-field-select'
import { FileBatchProgress } from './file-batch-progress'
import type { FileBatchFormValues } from './file-batch-values'
import {
  WorkspaceFileBatchFormValidator,
  defaultFileFieldId,
  defaultTitleFieldId,
  fileBatchRejection,
  fileFieldOptions,
  titleFieldOptions,
  titleFromFilename,
  unmetRequiredFields,
} from './file-batch-values'
import {
  fileBatchSlotKey,
  useFileBatchUpload,
} from '../../-use-file-batch-upload'

const rootApi = getRouteApi('__root__')

const FORM_FIELDS = ['titleFieldId', 'fileFieldId', 'entries'] as const

type Phase = 'preparing' | 'ready' | 'processing' | 'done' | 'error'

/** `true` when the drag brought a single `.zip`, which is the server path. */
function isSingleArchive(files: ReadonlyArray<File>): boolean {
  if (files.length !== 1) return false
  const name = files[0]?.name.toLowerCase() ?? ''
  return name.endsWith(`.${ROW_FILE_BATCH_ARCHIVE_EXTENSION}`)
}

/** The folder open on the Documents layout: every row of the batch is born in it. */
export type FileBatchFolder = {
  readonly fieldId: string
  readonly id: string
  readonly label: string
}

/**
 * The modal content, in its own component.
 *
 * `Dialog` only mounts the content when it opens, so this initializes itself and
 * resets on close — there is no `useEffect` tied to `open`.
 */
export function FileBatchContent({
  slug,
  table,
  files,
  folder,
}: {
  readonly slug: string
  readonly table: WorkspaceTableShowResponse
  readonly files: Array<File>
  readonly folder?: FileBatchFolder | null
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const { baseUrl } = rootApi.useLoaderData()

  const archiveMode = isSingleArchive(files)

  const [phase, setPhase] = React.useState<Phase>('preparing')
  const [batchId, setBatchId] = React.useState<string | null>(null)
  const [jobId, setJobId] = React.useState<string | null>(null)
  const [failureMessage, setFailureMessage] = React.useState<string | null>(
    null,
  )

  // Only the loose files upload here; the `.zip` goes through the API because the
  // server needs to open it.
  function computeLooseFiles(): Array<File> {
    if (archiveMode) return []
    return files
  }
  const looseFiles = computeLooseFiles()

  // The loose files only upload after "Criar": before, opening the modal already
  // wrote to storage what the person had not even confirmed.
  const [uploadRequested, setUploadRequested] = React.useState(false)
  const settings = useQuery(settingQueryOptions())
  const accepted = settings.data?.FILE_UPLOAD_ACCEPTED
  const maxSize = settings.data?.FILE_UPLOAD_MAX_SIZE ?? 0
  const rejectionOf = (file: File): string | null =>
    fileBatchRejection(file, { accepted: accepted ?? [], maxSize })
  const upload = useFileBatchUpload(looseFiles, uploadRequested, rejectionOf)
  // The commit "Criar" asked for, which waits for the uploads to finish.
  const autoCommitRef = React.useRef(false)

  const form = useForm<FileBatchFormValues>({
    resolver: zodResolver(WorkspaceFileBatchFormValidator, {
      error: messages.error,
    }),
    mode: 'onTouched',
    defaultValues: {
      titleFieldId: defaultTitleFieldId(table),
      fileFieldId: defaultFileFieldId(table),
      entries: [],
    },
  })

  // `key={field.id}` in the `map` below, never the index: with the index, removing a
  // row in the middle shuffles the other values.
  const entries = useFieldArray({ control: form.control, name: 'entries' })

  const archive = useRowFileBatchArchiveMutation()
  const commit = useRowFileBatchCommitMutation()
  // `mutate` is stable: it goes into the unmount effect key without re-firing it.
  const { mutate: discardStorage } = useStorageDeleteMutation()

  /**
   * Discards the attachments that uploaded and were never committed.
   *
   * The upload starts on open, and the presigned path `RowFileBatch` document
   * is only born **on commit** — so closing the modal after 300
   * files had uploaded left 300 `Storage` documents no batch
   * references, and the worker sweep only finds orphans *through* a batch.
   *
   * It is the same `shouldDeleteFromStorage` as `FileUploadWithStorage`: best
   * effort, on unmount. Closing the tab midway still leaks, as everywhere else
   * on the platform.
   */
  const committedRef = React.useRef(false)
  const discardRef = React.useRef<() => Array<string>>(() => [])
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    discardRef.current = upload.storagesToDiscard
  })

  React.useEffect((): (() => void) => {
    return (): void => {
      if (committedRef.current) return
      for (const storageId of discardRef.current()) {
        discardStorage({ storageId })
      }
    }
    // Only the unmount matters: `discardRef` isolates the read, and `discardStorage`
    // does not change between renders.
  }, [discardStorage])

  const startedRef = React.useRef(false)

  // Builds the list. In `.zip` mode it comes from the server, which reads the archive
  // structure; in loose mode it comes from the `File`s themselves. Runs only once
  // (`startedRef` holds StrictMode double effect): the effect event reads
  // `files`, the mutation and the form of the mount without putting them in the key.
  const buildEntries = React.useEffectEvent((): void => {
    if (!archiveMode) {
      entries.replace(
        files.map((file, index) => ({
          // The formula comes from the upload hook itself: it is the only join between the
          // form row and the slot, and the two diverging breaks neither the build
          // nor a test — the bars disappear and `storage` is never saved.
          key: fileBatchSlotKey(file, index),
          path: null,
          storage: null,
          name: file.name,
          title: titleFromFilename(file.name),
        })),
      )
      setPhase('ready')
      return
    }

    async function sendArchive(): Promise<void> {
      const file = files[0]
      if (!file) return

      try {
        const batch = await archive.mutateAsync({ slug, file })
        setBatchId(batch._id)
        entries.replace(
          batch.entries.map((entry, index) => ({
            key: `${index}:${entry.path ?? entry.name}`,
            path: entry.path,
            storage: entry.storage,
            name: entry.name,
            title: entry.title,
          })),
        )
        setPhase('ready')
      } catch (error) {
        setPhase('error')
        // Without this the only block that draws an error (`phase === 'error' &&
        // failureMessage`) did not match, and the modal stayed with a header, an empty
        // body and a disabled "Criar 0 registros" button.
        setFailureMessage(caughtMessage(error, m.rows_file_batch_read_error()))

        applyHTTPErrorToForm({
          form,
          error,
          fields: FORM_FIELDS,
          context:
            m.feedback_file_batch_content_could_not_read_compressed_file(),
        })
      }
    }

    void sendArchive()
  })

  React.useEffect((): void => {
    if (startedRef.current) return
    startedRef.current = true
    buildEntries()
  }, [])

  // The `storage`s arrive later, one by one. The form is the source of the list, so
  // it is where they land.
  React.useEffect((): void => {
    for (const slot of upload.slots) {
      if (!slot.storage) continue
      const index = entries.fields.findIndex((row) => row.key === slot.key)
      if (index < 0) continue
      if (form.getValues(`entries.${index}.storage`)) continue
      form.setValue(`entries.${index}.storage`, slot.storage)
    }
  }, [upload.slots, entries.fields, form])

  async function onRequestCreate(values: FileBatchFormValues): Promise<void> {
    if (looseFiles.length === 0 || upload.allStored) {
      await onValid(values)
      return
    }
    setUploadRequested(true)
  }

  // **They stay on at `done`.** Turning them off at the moment of the outcome reset the
  // socket (`INITIAL_STATE`) and changed the query key, so the
  // "completed" screen showed `0 de 0`, bar at 0% and -- worse -- **the list of
  // failed files vanished exactly when the user was going to read it**. The
  // factory `refetchInterval` already turns itself off on the terminal status.
  const isSettled = phase === 'processing' || phase === 'done'
  let settledJobId: string | null = null
  let settledBatchId: string | null = null
  if (isSettled) {
    settledJobId = jobId
    settledBatchId = batchId
  }

  const socket = useRowFileBatchSocket(baseUrl, settledJobId)

  // The socket serves the open tab; the query serves the first paint and whoever
  // reloaded. Both feed the same bar.
  const status = useQuery(rowFileBatchStatusQueryOptions(slug, settledBatchId))

  React.useEffect((): void => {
    if (!socket.completed) return
    toast.success(m.rows_file_batch_content_records_created(), {
      description: m.rows_file_batch_content_files_became_records({
        created: socket.completed.created,
        total: socket.completed.total,
      }),
    })
  }, [socket.completed])

  /**
   * **Second way out of `processing`, and it is the one that saves.**
   *
   * The socket is fragile by nature: the job may have been evicted from the queue
   * (`removeOnComplete`), the server `results` is a process `Map`, and one
   * lost reconnection is enough. Without this way out, the phase stayed `processing`
   * forever — the "Concluir" button never showed, the bar froze full, and the
   * listing invalidation, which lived inside the socket effect, **never
   * ran**: the created records did not show.
   */
  const settledStatus = status.data?.status

  // The socket outcome and the query status become the phase during
  // render, with no effect ("adjust state when a prop changes",
  // react.dev/learn/you-might-not-need-an-effect). The toast and the invalidation,
  // which leave React, stay in the effects.
  const [seenOutcome, setSeenOutcome] = React.useState({
    completed: socket.completed,
    error: socket.error,
    settledStatus,
  })
  if (
    seenOutcome.completed !== socket.completed ||
    seenOutcome.error !== socket.error ||
    seenOutcome.settledStatus !== settledStatus
  ) {
    setSeenOutcome({
      completed: socket.completed,
      error: socket.error,
      settledStatus,
    })
    if (socket.completed && seenOutcome.completed !== socket.completed) {
      setPhase('done')
    }
    if (socket.error && seenOutcome.error !== socket.error) {
      setPhase('error')
      setFailureMessage(socket.error.message)
    }
    if (
      settledStatus &&
      seenOutcome.settledStatus !== settledStatus &&
      ROW_FILE_BATCH_SETTLED.includes(settledStatus)
    ) {
      if (settledStatus === ROW_FILE_BATCH_STATUS.FAILED) {
        setPhase('error')
        setFailureMessage((previous) => previous ?? m.rows_file_batch_failed())
      } else {
        setPhase('done')
      }
    }
  }

  /**
   * The invalidation lives **outside** the socket effect, and depends only on the phase: it was
   * the socket that fired it, so losing the event meant a stale
   * listing with the records already created in the database.
   */
  React.useEffect((): void => {
    if (phase !== 'done') return
    void invalidateResources(queryClient, [['rowLists', slug]])
  }, [phase, slug, queryClient])

  const titleOptions = titleFieldOptions(table)
  const fileOptions = fileFieldOptions(table)

  // `useWatch` and not `form.watch`: `watch` re-renders the component that called
  // `useForm` -- which here is this one, with up to 500 rows inside.
  const watchedTitle = useWatch({
    control: form.control,
    name: 'titleFieldId',
  })
  const watchedFile = useWatch({ control: form.control, name: 'fileFieldId' })
  const missingRequired = unmetRequiredFields(table, watchedTitle, watchedFile)

  const isBusy =
    // The phase is the authority: `preparing` covers the `.zip` in flight, `processing`
    // covers the job. **Do not check `archive.isPending`** -- measured on screen, it
    // stays `pending` after the promise resolved (one call, one
    // 201 response, `mutateAsync` returned), and locked the whole screen in
    // `ready`: neither the "Criar N registros" button nor the selects responded.
    phase === 'preparing' ||
    phase === 'processing' ||
    upload.isUploading ||
    // Without this the button stayed enabled for the whole request: two clicks
    // became two batches and every record doubled on the loose files
    // path, which has no stable key for the server to deduplicate.
    commit.isPending

  async function onValid(values: FileBatchFormValues): Promise<void> {
    try {
      const result = await commit.mutateAsync({
        slug,
        batchId,
        titleFieldId: values.titleFieldId,
        fileFieldId: values.fileFieldId,
        ...(folder && {
          categoryFieldId: folder.fieldId,
          categoryIds: [folder.id],
        }),
        entries: values.entries.map((entry) => ({
          path: entry.path,
          storage: entry.storage,
          name: entry.name,
          title: entry.title,
        })),
      })

      // From here on the attachments belong to the batch: discarding them on unmount would erase
      // the file of the records the worker is creating.
      committedRef.current = true

      setBatchId(result.batchId)
      setJobId(result.jobId)
      setPhase('processing')
    } catch (error) {
      applyHTTPErrorToForm({
        form,
        error,
        fields: FORM_FIELDS,
        context: m.feedback_file_batch_content_could_not_create_records(),
      })

      // `applyHTTPErrorToForm` writes to `entries`/`root`, and the root error has no
      // field to show on: without this a commit 422 was silent.
      const rootError = form.formState.errors.root?.message
      if (rootError) setFailureMessage(rootError)
    }
  }

  // After the effect that saves `storage` (declared after `onValid`, which
  // it calls), in the same commit: when the last file becomes
  // Storage, `storage` is already in the form and the batch can be created.
  React.useEffect((): void => {
    if (!uploadRequested || autoCommitRef.current) return
    if (upload.isUploading || upload.hasFailure || !upload.allStored) return
    autoCommitRef.current = true
    void form.handleSubmit(onValid)()
  })

  const processed =
    socket.progress?.processed ?? status.data?.counters.processed ?? 0
  const total =
    socket.progress?.total ??
    status.data?.counters.total ??
    entries.fields.length
  const errorCount =
    socket.progress?.errors ?? status.data?.counters.errors ?? 0

  return (
    // The `<form>` wraps header, body and footer, like the
    // `dialog-pattern` reference. Before it only covered the body and the footer button
    // pointed to it by `id` — an indirection that only existed because the
    // structure was wrong.
    <form
      onSubmit={(event) => settle(form.handleSubmit(onRequestCreate)(event))}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DialogHeader>
        <DialogTitle>
          {m.rows_file_batch_content_create_records_files()}
        </DialogTitle>
        <DialogDescription>
          {m.rows_file_batch_content_one_record_per_file_name()}
          {folder &&
            ` ${m.rows_file_batch_content_records_enter_folder({ label: folder.label })}`}
        </DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 flex-1 auto-rows-min gap-6 overflow-y-auto py-4">
        {(phase === 'ready' || phase === 'preparing') && (
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="titleFieldId"
              control={form.control}
            >
              <FileBatchFieldSelect
                label={m.rows_file_batch_content_title_field()}
                placeholder={m.rows_file_batch_content_select_field()}
                options={titleOptions.map((item) => ({
                  value: item._id,
                  label: item.name,
                }))}
                disabled={isBusy}
              />
            </AppField>

            <AppField
              name="fileFieldId"
              control={form.control}
            >
              <FileBatchFieldSelect
                label={m.rows_file_batch_content_attachment_field()}
                placeholder={m.rows_file_batch_content_select_field()}
                options={fileOptions.map((item) => ({
                  value: item._id,
                  label: item.name,
                }))}
                disabled={isBusy}
              />
            </AppField>
          </FieldGroup>
        )}

        {missingRequired.length > 0 && phase === 'ready' && (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>
              {m.rows_file_batch_content_required_fields_stay_empty()}
            </AlertTitle>
            <AlertDescription>
              {missingRequired.map((field) => field.name).join(', ')}{' '}
              {m.rows_file_batch_content_every_record_fail_validation_make()}
            </AlertDescription>
          </Alert>
        )}

        {phase === 'preparing' && (
          <div className="flex flex-col gap-2">
            <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner />
              {m.rows_file_batch_content_reading_compressed_file()}
            </p>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        )}

        {phase === 'ready' && (
          <ItemGroup className="min-h-0 gap-2">
            {entries.fields.map((row, index) => {
              const slot = upload.slots.find((item) => item.key === row.key)
              let percent: number | null = null
              if (slot) percent = slot.percent

              return (
                <FileBatchEntryRow
                  key={row.id}
                  index={index}
                  control={form.control}
                  name={row.name}
                  size={slot?.file.size ?? 0}
                  percent={percent}
                  error={slot?.error ?? null}
                  disabled={isBusy}
                  onRemove={() => {
                    // Removes from both sides. Only from `useFieldArray` left the slot
                    // in `upload.slots`, and `hasFailure`/`isUploading` kept
                    // counting the removed row — removing exactly the one that
                    // failed did not unlock the button.
                    upload.dropSlot(row.key)
                    entries.remove(index)
                  }}
                />
              )
            })}
          </ItemGroup>
        )}

        {(phase === 'processing' || phase === 'done') && (
          <FileBatchProgress
            processed={processed}
            total={total}
            errors={errorCount}
            failures={status.data?.failures ?? []}
            isDone={phase === 'done'}
          />
        )}

        {failureMessage && (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>
              {m.rows_file_batch_content_could_not_continue()}
            </AlertTitle>
            <AlertDescription>{failureMessage}</AlertDescription>
          </Alert>
        )}
      </div>

      <DialogFooter>
        {phase !== 'done' && (
          <Button
            type="submit"
            disabled={
              isBusy ||
              entries.fields.length === 0 ||
              upload.hasFailure ||
              // The warning above says every record will fail; leaving the
              // button active invites exactly the outcome it
              // describes. The server rejects too, with 422.
              missingRequired.length > 0
            }
          >
            {(upload.isUploading || commit.isPending) && (
              <Spinner data-icon="inline-start" />
            )}
            {upload.isUploading && m.rows_file_batch_content_uploading_files()}
            {!upload.isUploading &&
              m.rows_file_batch_content_create_records({
                count: entries.fields.length,
              })}
          </Button>
        )}

        {/* No `useDismissableDialog`: the hook exists to close **on mutation
            success**, and here the commit success leads to `processing` — the
            modal stays open on purpose, showing the progress. Keeping a
            `ref` nobody fires was ceremony. What closes it is the
            `DialogClose` itself. */}
        <DialogClose
          render={
            <Button
              variant="outline"
              type="button"
            />
          }
        >
          {phase === 'done' && m.rows_file_batch_content_finish()}
          {phase !== 'done' && m.common_cancel()}
        </DialogClose>
      </DialogFooter>
    </form>
  )
}
