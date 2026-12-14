import { RestrictToVerticalAxis } from '@dnd-kit/abstract/modifiers'
import { arrayMove } from '@dnd-kit/helpers'
import { DragDropProvider } from '@dnd-kit/react'
import type { DragEndEvent } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import {
  DotsSixVerticalIcon,
  LinkSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import type { Control } from 'react-hook-form'
import { toast } from 'sonner'

import { DisabledReason } from '#/components/common/disabled-reason'
import {
  RowFormFieldCell,
  useSaveOnChangeForm,
} from '#/components/common/dynamic-field/render-row-form-field'
import { AutoSaveStatusIndicator } from '#/components/common/dynamic-table'
import { MoveButtons } from '#/components/common/move-buttons'
import { DataTableEmpty } from '#/components/common/table'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { FieldGroup, FieldTitle } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useAutoSave } from '#/hooks/use-auto-save'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import { useInvalidate } from '#/integrations/tanstack-query/invalidate'
import {
  useRelationshipLinkCreateMutation,
  useRelationshipLinkDeleteMutation,
  useRelationshipLinksReorderMutation,
} from '#/integrations/tanstack-query/mutations/relationship'
import {
  useTableRowCreateMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { relationshipLinksQueryOptions } from '#/integrations/tanstack-query/queries/relationship'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { DND_PLUGINS, moveByStep, sortableDrop } from '#/lib/dnd'
import { FIELD_TYPE } from '#/lib/entity'
import { setRowFieldErrors } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { isFieldShownInContext } from '#/lib/permission'
import type { RowValues } from '#/lib/table'
import {
  allRequiredFilled,
  buildCreateRowDefaultValues,
  buildRowPayload,
  buildUpdateRowDefaultValues,
  resolveFieldLabel,
} from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  WorkspaceFieldShowResponse,
  WorkspaceRelationshipLinkResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RelationshipSelectExistingSheet } from './relationship-select-existing-sheet'

// Opposite side of the link: from the current record (source) we reach the
// targetId; from the target we reach the sourceId.
export function otherIdOf(
  link: WorkspaceRelationshipLinkResponse,
  side: 'source' | 'target',
): string {
  if (side === 'source') return link.targetId
  return link.sourceId
}

/**
 * Invalidates the parent table rows and the links. The links live outside
 * `rows`: without the second key the linked list and the sheet "already linked"
 * only updated with F5.
 */
export function useInvalidateRelationshipRows(
  parentTableSlug: string,
): () => void {
  const invalidate = useInvalidate()
  return (): void => {
    void invalidate([['rows', parentTableSlug], ['relationships']])
  }
}

/**
 * Link a record to the current one. The same failure notice on the create sheet, on
 * "vincular existente" and on the draft card; `onChanged` reloads the list.
 */
export function useLinkCreate(
  link: {
    readonly tableSlug: string
    readonly relationshipId: string
    readonly side: 'source' | 'target'
    readonly recordId: string
  },
  onChanged?: () => void,
): ReturnType<typeof useRelationshipLinkCreateMutation> {
  return useRelationshipLinkCreateMutation({
    ...link,
    onSuccess: onChanged,
    onError(): void {
      toast.error(m.fields_relationship_rows_inline_could_not_link_record())
    },
  })
}

/**
 * Column of the linked tables (management and "vincular existente"): a simple
 * user field. The visibility on the list stays with the caller.
 */
export function isRelatedListField(field: WorkspaceFieldShowResponse): boolean {
  return (
    !field.trashed &&
    !field.native &&
    field.type !== FIELD_TYPE.FIELD_GROUP &&
    field.type !== FIELD_TYPE.RELATIONSHIP &&
    field.type !== FIELD_TYPE.STATUS &&
    field.type !== FIELD_TYPE.TRASHED_AT
  )
}

// Editable fields of the related table shown on each card, in the
// form order. Only simple fields; excludes natives, FIELD_GROUP and RELATIONSHIP:
// the link to the current record is automatic through the _id, so it makes no sense
// to ask to select the current table again nor to nest other links.
export function getRelatedFormFields(
  table: WorkspaceTableShowResponse,
): Array<WorkspaceFieldShowResponse> {
  return sortFieldsFor(
    table,
    'form',
    table.fields.filter(
      (field): field is WorkspaceFieldShowResponse =>
        !field.trashed &&
        !field.native &&
        field.type !== FIELD_TYPE.FIELD_GROUP &&
        field.type !== FIELD_TYPE.RELATIONSHIP &&
        field.type !== FIELD_TYPE.REACTION &&
        field.type !== FIELD_TYPE.EVALUATION &&
        field.type !== FIELD_TYPE.IDENTIFIER &&
        field.type !== FIELD_TYPE.STATUS &&
        field.type !== FIELD_TYPE.TRASHED_AT &&
        isFieldShownInContext(field, 'form'),
    ),
  )
}

type RelationshipRowsInlineProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly parentTableSlug: string
  readonly rowId?: string
  readonly canEdit: boolean
  readonly onEnsureParentRow?: () => Promise<string | undefined>
  readonly onChildAdded?: () => void
  readonly onLinkCountChange?: (count: number) => void
}

export function RelationshipRowsInline(
  props: RelationshipRowsInlineProps,
): React.JSX.Element {
  const {
    field,
    parentTableSlug,
    rowId,
    canEdit,
    onEnsureParentRow,
    onChildAdded,
    onLinkCountChange,
  } = props

  const relConfig = field.relationship
  const relationshipId = relConfig?.relationshipId ?? ''
  const side: 'source' | 'target' = relConfig?.side ?? 'source'
  const otherTableSlug = relConfig?.table?.slug ?? ''
  const isMultiple = Boolean(field.multiple)
  const recordId = rowId ?? ''

  const [page, setPage] = React.useState<number>(1)
  const [adding, setAdding] = React.useState<boolean>(false)
  const [drafts, setDrafts] = React.useState<Array<string>>([])
  const tempKeyRef = React.useRef<number>(0)
  const [orderedLinks, setOrderedLinks] = React.useState<
    Array<WorkspaceRelationshipLinkResponse>
  >([])

  const relatedTable = useQuery(tableQueryOptions(otherTableSlug))

  function computeRelatedFormFields(): Array<WorkspaceFieldShowResponse> {
    if (!relatedTable.data) return []
    return getRelatedFormFields(relatedTable.data)
  }
  const relatedFormFields = computeRelatedFormFields()

  const linksQuery = useQuery(
    relationshipLinksQueryOptions({
      tableSlug: parentTableSlug,
      relationshipId,
      side,
      recordId,
      page,
      perPage: 10,
    }),
  )

  const meta = linksQuery.data?.meta
  const links: Array<WorkspaceRelationshipLinkResponse> =
    linksQuery.data?.data ?? []

  // The local order (drag) follows the server list again when it
  // changes, comparing during render instead of in an effect.
  const [seenLinks, setSeenLinks] = React.useState<
    Array<WorkspaceRelationshipLinkResponse>
  >([])
  if (seenLinks !== links) {
    setSeenLinks(links)
    setOrderedLinks(links)
  }

  React.useEffect((): void => {
    onLinkCountChange?.(links.length)
  }, [links.length, onLinkCountChange])

  const invalidateRows = useInvalidateRelationshipRows(parentTableSlug)

  const deleteLink = useRelationshipLinkDeleteMutation({
    tableSlug: parentTableSlug,
    relationshipId,
    onSuccess(): void {
      invalidateRows()
    },
    onError(error): void {
      // Surfacing the backend message (e.g. RELATIONSHIP_REQUIRED when
      // unlinking the last link of a required field).
      handleApiError(error, {
        context: m.feedback_relationship_rows_inline_could_not_unlink_record(),
      })
    },
  })

  const reorderLinks = useRelationshipLinksReorderMutation({
    tableSlug: parentTableSlug,
    relationshipId,
    onError(): void {
      toast.error(m.fields_relationship_rows_inline_could_not_reorder_links())
    },
  })

  const ensureParent = async (): Promise<boolean> => {
    if (recordId) return true
    if (!onEnsureParentRow) return false
    const ensured = await onEnsureParentRow()
    if (!ensured) return false
    onChildAdded?.()
    return true
  }

  function handleRemove(linkId: string): void {
    // Required field: do not leave it without any link. The backend also blocks
    // (RELATIONSHIP_REQUIRED); here it is just the preventive warning.
    if (field.required && orderedLinks.length <= 1) {
      toast.error(m.fields_relationship_rows_inline_required_field(), {
        description:
          m.fields_relationship_rows_inline_link_another_record_before_unlinking(),
      })
      return
    }
    deleteLink.mutate({ linkId })
  }

  function handleDraftRemove(key: string): void {
    setDrafts((prev) => prev.filter((k) => k !== key))
  }

  function handleDraftCreated(key: string): void {
    setDrafts((prev) => prev.filter((k) => k !== key))
    onChildAdded?.()
    invalidateRows()
  }

  function applyOrder(
    next: Array<WorkspaceRelationshipLinkResponse> | null,
  ): void {
    if (!next) return
    setOrderedLinks(next)
    reorderLinks.mutate({
      items: next.map((l, index) => ({ linkId: l._id, order: index })),
    })
  }

  function handleDragEnd(event: DragEndEvent): void {
    const drop = sortableDrop(event)
    if (!drop) return
    applyOrder(arrayMove(orderedLinks, drop.initialIndex, drop.index))
  }

  // No "single item" lock: the repeater only mounts on the N:N side
  // (`isManagedRelationship`), and the single side uses the combobox.
  const handleAdd = async (): Promise<void> => {
    if (adding) return
    setAdding(true)
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    let ok: boolean
    try {
      ok = await ensureParent()
    } catch (error) {
      setAdding(false)
      throw error
    }
    if (ok) {
      tempKeyRef.current += 1
      const key = `draft-${tempKeyRef.current.toString()}`
      setDrafts((prev) => [...prev, key])
    }
    setAdding(false)
  }

  // Without a relationship, or an anonymous public form (no parent record and no way to
  // create a draft): only the title and the warning.
  let notice: React.ReactNode = null
  if (!recordId && !onEnsureParentRow) {
    notice = (
      <React.Fragment>
        {m.fields_relationship_rows_inline_save_record_add({
          value: resolveFieldLabel(field, 'detail').toLowerCase(),
        })}
      </React.Fragment>
    )
  }
  if (!relationshipId) notice = m.rows_relationship_unavailable()
  if (notice) {
    return (
      <div
        data-slot="relationship-rows-inline"
        className="flex flex-col gap-2"
      >
        <FieldTitle className="ml-2">
          {resolveFieldLabel(field, 'detail')}
        </FieldTitle>
        <Empty className="border p-3">
          <EmptyHeader>
            <EmptyDescription>{notice}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  // Reorder only with a single page: the order is the absolute index.
  const singlePage = !meta || meta.lastPage <= 1
  const canReorder = isMultiple && canEdit && singlePage
  const showAdd = canEdit

  return (
    <div
      data-slot="relationship-rows-inline"
      data-testid="relationship-rows-inline"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <FieldTitle className="ml-2">
          {resolveFieldLabel(field, 'detail')}
        </FieldTitle>
        {showAdd && (
          <div className="flex items-center gap-2">
            {relatedTable.data && (
              <RelationshipSelectExistingSheet
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                  />
                }
                field={field}
                relatedTable={relatedTable.data}
                parentTableSlug={parentTableSlug}
                relationshipId={relationshipId}
                side={side}
                recordId={recordId}
                onChanged={invalidateRows}
              >
                <span>{m.fields_relationship_rows_inline_link_existing()}</span>
              </RelationshipSelectExistingSheet>
            )}
            {!relatedTable.data && (
              <DisabledReason reason={m.rows_relationship_related_loading()}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                >
                  <span>
                    {m.fields_relationship_rows_inline_link_existing()}
                  </span>
                </Button>
              </DisabledReason>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={adding}
              onClick={(): void => {
                void handleAdd()
              }}
            >
              {adding && <Spinner data-icon="inline-start" />}
              {!adding && <PlusIcon data-icon="inline-start" />}
              <span>{m.fields_relationship_rows_inline_create_new()}</span>
            </Button>
          </div>
        )}
      </div>

      {linksQuery.isLoading && (
        <div className="flex items-center justify-center p-4">
          <Spinner className="opacity-50" />
        </div>
      )}

      {!linksQuery.isLoading && orderedLinks.length + drafts.length === 0 && (
        <DataTableEmpty
          icon={LinkSimpleIcon}
          title={m.fields_relationship_rows_inline_no_item_added_use_add()}
          className="border p-4 md:p-4"
        />
      )}

      {orderedLinks.length > 0 && (
        <DragDropProvider
          plugins={DND_PLUGINS}
          onDragEnd={handleDragEnd}
        >
          <div className="flex flex-col gap-3">
            {orderedLinks.map((link, index): React.JSX.Element => {
              const otherId = otherIdOf(link, side)
              return (
                <SortableRelationshipCard
                  key={link._id}
                  linkId={link._id}
                  index={index}
                  count={orderedLinks.length}
                  onMove={(step): void =>
                    applyOrder(
                      moveByStep(orderedLinks, orderedLinks, link, step),
                    )
                  }
                  sortable={canReorder}
                  otherTableSlug={otherTableSlug}
                  otherId={otherId}
                  fields={relatedFormFields}
                  canEdit={canEdit}
                  isRemoving={deleteLink.isPending}
                  onRemove={(): void => handleRemove(link._id)}
                />
              )
            })}
          </div>
        </DragDropProvider>
      )}

      {drafts.length > 0 && (
        <div className="flex flex-col gap-3">
          {drafts.map((key, index): React.JSX.Element => (
            <RelationshipDraftCard
              key={key}
              index={orderedLinks.length + index}
              otherTableSlug={otherTableSlug}
              parentTableSlug={parentTableSlug}
              relationshipId={relationshipId}
              side={side}
              recordId={recordId}
              fields={relatedFormFields}
              onCreated={(): void => handleDraftCreated(key)}
              onCancel={(): void => handleDraftRemove(key)}
            />
          ))}
        </div>
      )}

      {meta && meta.lastPage > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={(): void => setPage((p) => Math.max(1, p - 1))}
          >
            {m.fields_relationship_rows_inline_previous()}
          </Button>
          <span className="text-muted-foreground">
            {meta.page} / {meta.lastPage}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= meta.lastPage}
            onClick={(): void => setPage((p) => p + 1)}
          >
            {m.fields_relationship_rows_inline_next()}
          </Button>
        </div>
      )}
    </div>
  )
}

type SortableRelationshipCardProps = {
  readonly linkId: string
  readonly index: number
  /** How many items: the "move" button at the end is disabled. */
  readonly count: number
  /** "Move" by click, the single-pointer alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly sortable: boolean
  readonly otherTableSlug: string
  readonly otherId: string
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly canEdit: boolean
  readonly isRemoving: boolean
  readonly onRemove: () => void
}

function SortableRelationshipCard({
  linkId,
  index,
  count,
  onMove,
  sortable,
  otherTableSlug,
  otherId,
  fields,
  canEdit,
  isRemoving,
  onRemove,
}: SortableRelationshipCardProps): React.JSX.Element {
  // The label is the same as the card header ("Item 2"), which is what the
  // drag announcement (`lib/dnd.ts`) and the move buttons read.
  const label = m.rows_relationship_item_position({ position: index + 1 })
  const { ref, targetRef, handleRef } = useSortable({
    id: linkId,
    index,
    disabled: !sortable,
    data: {
      label,
    },
    modifiers: [RestrictToVerticalAxis],
  })

  // Without a handle, `Accessibility` would make the whole card the drag button
  // (`role`, `tabindex`), even when disabled: without reordering, the card is only a target.
  let nodeRef = targetRef
  let dragHandle: React.ReactNode = null
  if (sortable) {
    nodeRef = ref
    dragHandle = (
      <span className="inline-flex items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-auto cursor-grab text-muted-foreground hover:bg-transparent hover:text-foreground"
          aria-label={m.fields_relationship_rows_inline_reorder_item({
            value: (index + 1).toString(),
          })}
          ref={handleRef}
        >
          <DotsSixVerticalIcon />
        </Button>
        <MoveButtons
          item={label}
          index={index}
          count={count}
          onMove={onMove}
        />
      </span>
    )
  }

  return (
    <div ref={nodeRef}>
      <RelationshipItemCard
        index={index}
        otherTableSlug={otherTableSlug}
        otherId={otherId}
        fields={fields}
        canEdit={canEdit}
        isRemoving={isRemoving}
        onRemove={onRemove}
        dragHandle={dragHandle}
      />
    </div>
  )
}

type RelationshipItemCardProps = {
  readonly index: number
  readonly otherTableSlug: string
  readonly otherId: string
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly canEdit: boolean
  readonly isRemoving: boolean
  readonly onRemove: () => void
  readonly dragHandle: React.ReactNode
}

export function RelationshipItemCard(
  props: RelationshipItemCardProps,
): React.JSX.Element {
  return (
    <UploadingProvider>
      <RelationshipItemCardLoader {...props} />
    </UploadingProvider>
  )
}

function RelationshipItemCardLoader(
  props: RelationshipItemCardProps,
): React.JSX.Element {
  const related = useQuery(rowQueryOptions(props.otherTableSlug, props.otherId))

  if (related.isLoading || !related.data) {
    return (
      <div className="flex items-center justify-center rounded-md border p-4">
        <Spinner className="opacity-50" />
      </div>
    )
  }

  return (
    <RelationshipItemCardForm
      {...props}
      row={related.data}
    />
  )
}

type RelationshipItemCardFormProps = Merge<
  RelationshipItemCardProps,
  {
    readonly row: WorkspaceRowShowResponse
  }
>

function RelationshipItemCardForm({
  row,
  index,
  otherTableSlug,
  otherId,
  fields,
  canEdit,
  isRemoving,
  onRemove,
  dragHandle,
}: RelationshipItemCardFormProps): React.JSX.Element {
  const isUploading = useIsUploading()

  const defaultValues: ReturnType<typeof buildUpdateRowDefaultValues> =
    buildUpdateRowDefaultValues(row, fields)

  const { form, isDirty, triggerSaveRef } = useSaveOnChangeForm(
    defaultValues,
    fields,
  )

  const update = useTableRowUpdateMutation({
    onError(error: HTTPError): void {
      handleApiError(error, {
        context:
          m.feedback_relationship_rows_inline_error_saving_related_record(),
        onFieldErrors: setRowFieldErrors(form),
      })
    },
  })

  const performSave = async (): Promise<void> => {
    if (isUploading) return
    const payload = buildRowPayload(form.getValues(), fields)
    await update.mutateAsync({
      slug: otherTableSlug,
      rowId: otherId,
      data: payload,
    })
  }

  const canSaveCallback = (): boolean => isDirty
  const isDirtyCallback = (): boolean => isDirty

  const { status, lastSavedAt, triggerSave, cancelPending } = useAutoSave({
    onSave: performSave,
    isDraft: false,
    canSave: canSaveCallback,
    isDirty: isDirtyCallback,
  })

  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    triggerSaveRef.current = triggerSave
  })

  const handleRemove = (): void => {
    cancelPending()
    onRemove()
  }

  return (
    <RelationshipCardShell
      index={index}
      status={status}
      lastSavedAt={lastSavedAt}
      canEdit={canEdit}
      isRemoving={isRemoving}
      onRemove={handleRemove}
      dragHandle={dragHandle}
      fields={fields}
      control={form.control}
      tableSlug={otherTableSlug}
    />
  )
}

type RelationshipDraftCardProps = {
  readonly index: number
  readonly otherTableSlug: string
  readonly parentTableSlug: string
  readonly relationshipId: string
  readonly side: 'source' | 'target'
  readonly recordId: string
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly onCreated: () => void
  readonly onCancel: () => void
}

function RelationshipDraftCard(
  props: RelationshipDraftCardProps,
): React.JSX.Element {
  return (
    <UploadingProvider>
      <RelationshipDraftCardContent {...props} />
    </UploadingProvider>
  )
}

function RelationshipDraftCardContent({
  index,
  otherTableSlug,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  fields,
  onCreated,
  onCancel,
}: RelationshipDraftCardProps): React.JSX.Element {
  const isUploading = useIsUploading()

  const defaultValues: ReturnType<typeof buildCreateRowDefaultValues> =
    buildCreateRowDefaultValues(fields)

  const createdRef = React.useRef<boolean>(false)
  const { form, isDirty, triggerSaveRef } = useSaveOnChangeForm(
    defaultValues,
    fields,
  )

  const createRow = useTableRowCreateMutation({
    onError(error: HTTPError): void {
      handleApiError(error, {
        context:
          m.feedback_relationship_rows_inline_error_creating_related_record(),
        onFieldErrors: setRowFieldErrors(form),
      })
    },
  })

  const createLink = useLinkCreate({
    tableSlug: parentTableSlug,
    relationshipId,
    side,
    recordId,
  })

  const performSave = async (): Promise<void> => {
    if (createdRef.current) return
    if (isUploading) return
    const payload = buildRowPayload(form.getValues(), fields)
    if (!allRequiredFilled(payload, fields)) return
    createdRef.current = true
    try {
      const created = await createRow.mutateAsync({
        slug: otherTableSlug,
        data: payload,
      })
      await createLink.mutateAsync({ otherId: String(created._id) })
      onCreated()
    } catch {
      createdRef.current = false
    }
  }

  const canSaveCallback = (): boolean => {
    if (!isDirty) return false
    return allRequiredFilled(buildRowPayload(form.getValues(), fields), fields)
  }

  const isDirtyCallback = (): boolean => isDirty

  const { status, lastSavedAt, triggerSave, cancelPending } = useAutoSave({
    onSave: performSave,
    isDraft: false,
    canSave: canSaveCallback,
    isDirty: isDirtyCallback,
  })

  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    triggerSaveRef.current = triggerSave
  })

  const isPending = createRow.isPending || createLink.isPending

  const handleRemove = (): void => {
    cancelPending()
    onCancel()
  }

  return (
    <RelationshipCardShell
      index={index}
      status={status}
      lastSavedAt={lastSavedAt}
      canEdit={true}
      isRemoving={isPending}
      onRemove={handleRemove}
      dragHandle={null}
      fields={fields}
      control={form.control}
      tableSlug={otherTableSlug}
    />
  )
}

type RelationshipCardShellProps = {
  readonly index: number
  readonly status: React.ComponentProps<
    typeof AutoSaveStatusIndicator
  >['status']
  readonly lastSavedAt: React.ComponentProps<
    typeof AutoSaveStatusIndicator
  >['lastSavedAt']
  readonly canEdit: boolean
  readonly isRemoving: boolean
  readonly onRemove: () => void
  readonly dragHandle: React.ReactNode
  /** The card fields, drawn in the caller form. */
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly control: Control<RowValues>
  readonly tableSlug: string
}

function RelationshipCardShell({
  index,
  status,
  lastSavedAt,
  canEdit,
  isRemoving,
  onRemove,
  dragHandle,
  fields,
  control,
  tableSlug,
}: RelationshipCardShellProps): React.JSX.Element {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {dragHandle}
          {m.fields_relationship_rows_inline_item({
            value: (index + 1).toString(),
          })}
          <AutoSaveStatusIndicator
            status={status}
            lastSavedAt={lastSavedAt}
          />
        </CardTitle>
        {canEdit && (
          <CardAction>
            <Button
              aria-label={m.fields_relationship_rows_inline_remove_link()}
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={isRemoving}
              onClick={onRemove}
            >
              {isRemoving && <Spinner />}
              {!isRemoving && <TrashIcon />}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <FieldGroup className="flex-row flex-wrap gap-4">
          {fields.map((cardField) => (
            <RowFormFieldCell
              key={cardField._id}
              field={cardField}
              control={control}
              options={{ tableSlug }}
            />
          ))}
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
