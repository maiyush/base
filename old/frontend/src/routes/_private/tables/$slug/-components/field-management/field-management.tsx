import { RestrictToVerticalAxis } from '@dnd-kit/abstract/modifiers'
import { DragDropProvider } from '@dnd-kit/react'
import type { DragEndEvent } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import {
  ArchiveBoxIcon,
  DotsSixVerticalIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React, { useEffect, useRef, useState } from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { MoveButtons } from '#/components/common/move-buttons'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { TruncatedText } from '#/components/common/truncated-text'
import { Button, buttonVariants } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import { Item, ItemActions, ItemContent, ItemGroup } from '#/components/ui/item'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { cn } from '#/lib/cn'
import { DND_PLUGINS, moveByStep, moveToSlot, sortableDrop } from '#/lib/dnd'
import { headerSorter } from '#/lib/document-helpers'
import { FIELD_TYPE } from '#/lib/entity'
import {
  CONTEXT_BY_VISIBILITY_KEY,
  isFieldShownInContext,
} from '#/lib/permission'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import type {
  EditFieldLink,
  FieldManagementActions,
  VisibilityKey,
  WidthKey,
} from './field-management-context'
import {
  FieldManagementProvider,
  WIDTH_RULES,
  useFieldManagement,
} from './field-management-context'

// Current visibility value of the field for a toggle key: `showInFilter`
// is a boolean; list/form/detail derive from the binding (not NOBODY = visible).
// A group child field on the List tab uses `visibleInParentList` (not the binding).
function fieldVisibilityValue(
  field: WorkspaceFieldShowResponse,
  visibilityKey: VisibilityKey,
  isParentListChild?: boolean,
): boolean {
  if (visibilityKey === 'showInFilter') return field.showInFilter
  if (visibilityKey === 'showInList' && isParentListChild) {
    return Boolean(field.visibleInParentList)
  }
  const context = CONTEXT_BY_VISIBILITY_KEY[visibilityKey]
  if (!context) return false
  return isFieldShownInContext(field, context)
}

// Internal system fields that must never be manageable in the UI.
// Filters by slug (stable) besides the type, covering legacy data where the type differs.
const SYSTEM_INTERNAL_FIELD_SLUGS: ReadonlyArray<string> = [
  'status',
  'trashed',
  'trashedAt',
]

function isManageableField(
  field: WorkspaceFieldShowResponse,
  excludeNative: boolean | undefined,
  visibilityKey: VisibilityKey,
): boolean {
  if (field.trashed) return false
  // HTML_CONTENT only exists on the form (and on the detail): it becomes neither a column nor a
  // filter, so it is not offered on the List and Filters tabs.
  if (
    field.type === FIELD_TYPE.HTML_CONTENT &&
    (visibilityKey === 'showInList' || visibilityKey === 'showInFilter')
  ) {
    return false
  }
  if (excludeNative && field.native) return false
  if (SYSTEM_INTERNAL_FIELD_SLUGS.includes(field.slug)) return false
  if (field.type === FIELD_TYPE.STATUS) return false
  if (field.type === FIELD_TYPE.TRASHED_AT) return false
  return true
}

/** The fields in the given order; whoever is not in it goes to the end. */
function sortByOrder(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  order: Array<string>,
): Array<WorkspaceFieldShowResponse> {
  return [...fields].sort(headerSorter(order))
}

function EditFieldLinkButton({
  field,
  editLink,
}: {
  readonly field: WorkspaceFieldShowResponse
  readonly editLink: EditFieldLink
}): React.JSX.Element {
  return (
    <Link
      to="/tables/$slug/field/$fieldId"
      {...editLink}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }))}
      data-slot="button"
      aria-label={m.fields_field_management_edit_field({
        value: resolveFieldLabel(field),
      })}
    >
      <PencilIcon />
    </Link>
  )
}

// Each section is a `useSortable` group, and only accepts its own items.
const SECTION_VISIBLE = 'visible'
const SECTION_HIDDEN = 'hidden'
type FieldSection = typeof SECTION_VISIBLE | typeof SECTION_HIDDEN

type SortableManagementItemProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly index: number
  readonly section: FieldSection
  /** How many items in the section: the "move" button at the end is disabled. */
  readonly count: number
  /** "Move" by click, the single-pointer alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly disabled?: boolean
  readonly dimmed?: boolean
  readonly visibilityKey: VisibilityKey
  readonly isParentListChild?: boolean
  readonly widthKey?: WidthKey
  readonly editLink: EditFieldLink
  readonly onToggleVisibility: () => void
  readonly onWidthChange?: (width: number) => void
  readonly isTogglingVisibility?: boolean
  readonly isChangingWidth?: boolean
}

function SortableManagementItem({
  field,
  index,
  section,
  count,
  onMove,
  disabled,
  dimmed,
  visibilityKey,
  isParentListChild,
  widthKey,
  editLink,
  onToggleVisibility,
  onWidthChange,
  isTogglingVisibility,
  isChangingWidth,
}: SortableManagementItemProps): React.JSX.Element {
  const { ref, handleRef, isDragSource } = useSortable({
    id: field._id,
    index,
    group: section,
    type: section,
    accept: section,
    disabled,
    data: { label: resolveFieldLabel(field) },
    modifiers: [RestrictToVerticalAxis],
  })

  const isVisible = fieldVisibilityValue(
    field,
    visibilityKey,
    isParentListChild,
  )
  let currentWidth: number | null = null
  if (widthKey) {
    const rule = WIDTH_RULES[widthKey]
    // What the screen applies, not what is saved below the floor.
    currentWidth = Math.min(rule.max, Math.max(rule.min, field[widthKey] ?? 50))
  }

  // The input draft follows the saved width again when it changes,
  // comparing during render instead of in an effect.
  const [localWidth, setLocalWidth] = useState<string>(
    String(currentWidth ?? 0),
  )
  const [seenWidth, setSeenWidth] = useState(currentWidth)
  if (seenWidth !== currentWidth) {
    setSeenWidth(currentWidth)
    setLocalWidth(String(currentWidth ?? 0))
  }
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return (): void => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  let visibilityTitle = m.fields_field_management_show_field()
  let visibilityLabel = m.fields_field_management_show_field_named({
    name: resolveFieldLabel(field),
  })
  if (isVisible) {
    visibilityTitle = m.fields_field_management_hide_field()
    visibilityLabel = m.fields_field_management_hide_field_named({
      name: resolveFieldLabel(field),
    })
  }

  return (
    <div
      data-slot="sortable-management-item"
      ref={ref}
      data-dimmed={dimmed || undefined}
      data-dragging={isDragSource || undefined}
      className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3 shadow-sm min-w-0 data-dimmed:bg-muted/50 data-dragging:opacity-50"
    >
      <TruncatedText
        value={resolveFieldLabel(field)}
        className="text-sm font-medium"
      />
      <div className="flex items-center gap-1 shrink-0">
        {widthKey && onWidthChange && (
          <InputGroup className="w-24">
            <InputGroupInput
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label={m.fields_field_management_width({
                value: resolveFieldLabel(field),
                unit: WIDTH_RULES[widthKey].unit,
              })}
              title={m.fields_field_management_between({
                min: WIDTH_RULES[widthKey].min,
                max: WIDTH_RULES[widthKey].max,
                unit: WIDTH_RULES[widthKey].unit,
              })}
              value={localWidth}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, '')
                setLocalWidth(raw)
                if (raw === '') return
                // Range ceiling and floor: `99999` pushed the table off
                // the screen, and below the floor nothing changed on the column.
                const rule = WIDTH_RULES[widthKey]
                const val = Math.min(rule.max, Math.max(rule.min, Number(raw)))
                if (debounceRef.current) clearTimeout(debounceRef.current)
                debounceRef.current = setTimeout(() => {
                  setLocalWidth(String(val))
                  onWidthChange(val)
                }, 500)
              }}
              disabled={isChangingWidth}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText
                aria-hidden="true"
                className="text-xs"
              >
                {WIDTH_RULES[widthKey].unit}
              </InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleVisibility}
          disabled={isTogglingVisibility}
          title={visibilityTitle}
          aria-label={visibilityLabel}
        >
          {isVisible && <EyeIcon />}
          {!isVisible && <EyeSlashIcon className="text-muted-foreground" />}
        </Button>
        <EditFieldLinkButton
          field={field}
          editLink={editLink}
        />
        <MoveButtons
          item={resolveFieldLabel(field)}
          index={index}
          count={count}
          disabled={disabled}
          onMove={onMove}
        />
        <Button
          aria-label={m.fields_field_management_drag_field({
            value: resolveFieldLabel(field),
          })}
          variant="ghost"
          size="icon"
          className="cursor-grab active:cursor-grabbing"
          ref={handleRef}
        >
          <DotsSixVerticalIcon />
        </Button>
      </div>
    </div>
  )
}

type TrashedItemProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly editLink: EditFieldLink
  readonly onDelete: () => void
  readonly onRestore: () => void
  readonly canDelete: boolean
  readonly isDeleting?: boolean
  readonly isRestoring?: boolean
}

function TrashedItem({
  field,
  editLink,
  onDelete,
  onRestore,
  canDelete,
  isDeleting = false,
  isRestoring = false,
}: TrashedItemProps): React.JSX.Element {
  return (
    <Item
      role="listitem"
      variant="outline"
      className="flex-nowrap bg-muted/50"
    >
      <ItemContent className="min-w-0">
        <TruncatedText
          value={resolveFieldLabel(field)}
          className="text-sm text-muted-foreground"
        />
      </ItemContent>
      <ItemActions className="gap-1">
        <ConfirmDialog
          render={
            <Button
              variant="ghost"
              size="icon"
              className="text-success hover:text-success"
              disabled={isRestoring || isDeleting}
              title={m.fields_field_management_restore_field_3()}
              aria-label={m.fields_field_management_restore_field_2({
                value: resolveFieldLabel(field),
              })}
            >
              {isRestoring && <Spinner />}
              {!isRestoring && <ArchiveBoxIcon />}
            </Button>
          }
          destructive={false}
          isPending={isRestoring}
          onConfirm={(close) => {
            onRestore()
            close()
          }}
        >
          <ConfirmDialogHeader>
            <ConfirmDialogTitle>
              {m.fields_field_management_restore_field({
                value: resolveFieldLabel(field),
              })}
            </ConfirmDialogTitle>
            <ConfirmDialogDescription>
              {m.fields_field_management_field_shows_up_again_list()}
            </ConfirmDialogDescription>
          </ConfirmDialogHeader>
          <ConfirmDialogFooter>
            <ConfirmDialogCancel />
            <ConfirmDialogConfirm>{m.common_restore()}</ConfirmDialogConfirm>
          </ConfirmDialogFooter>
        </ConfirmDialog>
        {/* Disabled does not navigate: an <a> has no `disabled`, so the
            plain button takes its place while deleting/restoring. */}
        {(isDeleting || isRestoring) && (
          <Button
            aria-label={m.fields_field_management_edit_field({
              value: resolveFieldLabel(field),
            })}
            variant="ghost"
            size="icon"
            disabled
          >
            <PencilIcon />
          </Button>
        )}
        {!isDeleting && !isRestoring && (
          <EditFieldLinkButton
            field={field}
            editLink={editLink}
          />
        )}
        {canDelete && (
          <PermanentDeleteConfirmDialog
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive"
                disabled={isDeleting || isRestoring}
                title={m.common_delete_permanently()}
                aria-label={m.fields_field_management_permanently_delete_field({
                  value: resolveFieldLabel(field),
                })}
              >
                <TrashIcon />
              </Button>
            }
            itemsCount={1}
            isPending={isDeleting}
            onConfirm={(close) => {
              onDelete()
              close()
            }}
          >
            <PermanentDeleteHeader>
              <PermanentDeleteTitle>
                {m.fields_field_management_delete_field_permanently({
                  value: resolveFieldLabel(field),
                })}
              </PermanentDeleteTitle>
              <PermanentDeleteDescription>
                {m.fields_field_management_action_irreversible_field_permanently_deleted()}
              </PermanentDeleteDescription>
            </PermanentDeleteHeader>
            <PermanentDeleteWarning />
            <PermanentDeleteChallenge />
            <PermanentDeleteFooter>
              <PermanentDeleteCancel />
              <PermanentDeleteConfirm>
                {m.common_delete_permanently()}
              </PermanentDeleteConfirm>
            </PermanentDeleteFooter>
          </PermanentDeleteConfirmDialog>
        )}
      </ItemActions>
    </Item>
  )
}

type RootProps = {
  readonly actions: FieldManagementActions
  readonly children: React.ReactNode
}

export function FieldManagementRoot({
  actions,
  children,
}: RootProps): React.JSX.Element {
  return (
    <FieldManagementProvider value={actions}>
      <div
        data-testid="field-management"
        className="flex flex-col flex-1 min-h-0 overflow-hidden"
      >
        {children}
      </div>
    </FieldManagementProvider>
  )
}

export function FieldManagementTabs(): React.JSX.Element {
  const { fields } = useFieldManagement('FieldManagementTabs')

  const nonNativeFields = fields.filter((f) => !f.native)
  const trashedCount = nonNativeFields.filter((f) => f.trashed).length

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <Tabs
        defaultValue="display"
        className="w-full max-w-6xl mx-auto flex flex-col flex-1 min-h-0"
      >
        <div className="px-4 pt-4 shrink-0">
          {/* Flex with gap, no 5-track grid (#36): ~96px per tab glued
              "FormuláriosDetalhes", cut "Lixeira" and the active tab
              indicator went out of place. */}
          <TabsList className="flex w-full gap-1 overflow-x-auto [&>*]:flex-none mb-4">
            <TabsTrigger value="display">
              {m.fields_field_management_list()}
            </TabsTrigger>
            <TabsTrigger value="filter">{m.common_filters()}</TabsTrigger>
            <TabsTrigger value="form">
              {m.fields_field_management_forms()}
            </TabsTrigger>
            <TabsTrigger value="detail">
              {m.fields_field_management_details()}
            </TabsTrigger>
            <TabsTrigger
              value="trashed"
              disabled={trashedCount === 0}
            >
              {m.fields_field_management_trash()}
              {trashedCount > 0 && ` (${trashedCount})`}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="display"
          className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
        >
          <FieldManagementList visibilityKey="showInList" />
        </TabsContent>

        <TabsContent
          value="filter"
          className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
        >
          <FieldManagementList visibilityKey="showInFilter" />
        </TabsContent>

        <TabsContent
          value="form"
          className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
        >
          <FieldManagementList
            visibilityKey="showInForm"
            excludeNative
          />
        </TabsContent>

        <TabsContent
          value="detail"
          className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
        >
          <FieldManagementList visibilityKey="showInDetail" />
        </TabsContent>

        <TabsContent
          value="trashed"
          className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
        >
          <FieldManagementTrashedList excludeNative />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** The width each tab edits; Filters has no width. */
const WIDTH_KEY_BY_VISIBILITY: Partial<Record<VisibilityKey, WidthKey>> = {
  showInForm: 'widthInForm',
  showInList: 'widthInList',
  showInDetail: 'widthInDetail',
}

type ListProps = {
  readonly visibilityKey: VisibilityKey
  readonly excludeNative?: boolean
}

export function FieldManagementList({
  visibilityKey,
  excludeNative,
}: ListProps): React.JSX.Element {
  const {
    fields: allFields,
    parentListChildFields,
    parentListChildIds,
    fieldOrderList,
    fieldOrderForm,
    fieldOrderFilter,
    fieldOrderDetail,
    onToggleVisibility,
    onChangeWidth,
    onSaveOrder,
    editFieldLink,
    togglingFieldId,
    changingWidthFieldId,
    isSavingOrder,
  } = useFieldManagement('FieldManagementList')

  // Only the List tab brings the eligible group child fields (config
  // `showInParentList`); those use `visibleInParentList` as visibility.
  function isParentListChild(field: WorkspaceFieldShowResponse): boolean {
    return visibilityKey === 'showInList' && parentListChildIds.has(field._id)
  }

  const orderByVisibility: Record<VisibilityKey, Array<string>> = {
    showInList: fieldOrderList,
    showInForm: fieldOrderForm,
    showInFilter: fieldOrderFilter,
    showInDetail: fieldOrderDetail,
  }
  const orderArray = orderByVisibility[visibilityKey]

  function computeManagedFields(): Array<WorkspaceFieldShowResponse> {
    const base = allFields.filter((f) =>
      isManageableField(f, excludeNative, visibilityKey),
    )
    if (visibilityKey !== 'showInList') return base
    return [...base, ...parentListChildFields]
  }
  const managedFields = computeManagedFields()

  const [orderedIds, setOrderedIds] = useState<Array<string>>(() => {
    if (orderArray.length === 0) return managedFields.map((f) => f._id)
    return sortByOrder(managedFields, orderArray).map((f) => f._id)
  })
  const [hasChanges, setHasChanges] = useState(false)

  // Syncs IDs when fields are added or removed (not on
  // toggle), comparing the list during render instead of in an effect.
  const [seenManagedFields, setSeenManagedFields] = useState(managedFields)
  if (seenManagedFields !== managedFields) {
    setSeenManagedFields(managedFields)
    const updatedIds = managedFields.map((f) => f._id)
    setOrderedIds((prev) => {
      const kept = prev.filter((id) => updatedIds.includes(id))
      const added = updatedIds.filter((id) => !prev.includes(id))
      if (kept.length === prev.length && added.length === 0) return prev
      return [...kept, ...added]
    })
  }

  function computeOrderedFields(): Array<WorkspaceFieldShowResponse> {
    if (orderedIds.length === 0) return managedFields
    return sortByOrder(managedFields, orderedIds)
  }
  const orderedFields = computeOrderedFields()

  const visibleFields = orderedFields.filter((f) =>
    fieldVisibilityValue(f, visibilityKey, isParentListChild(f)),
  )
  const hiddenFields = orderedFields.filter(
    (f) => !fieldVisibilityValue(f, visibilityKey, isParentListChild(f)),
  )

  const widthKey = WIDTH_KEY_BY_VISIBILITY[visibilityKey]

  // The item only accepts its own section (`useSortable` `type`/`accept`): the
  // eye is what switches sections. The `index` counts only the section.
  const allIds = orderedFields.map((f) => f._id)
  const idsBySection = {
    [SECTION_VISIBLE]: visibleFields.map((f) => f._id),
    [SECTION_HIDDEN]: hiddenFields.map((f) => f._id),
  } satisfies Record<FieldSection, Array<string>>

  function applyOrder(next: Array<string> | null): void {
    if (!next) return
    setOrderedIds(next)
    setHasChanges(true)
  }

  function handleDragEnd(event: DragEndEvent): void {
    const drop = sortableDrop(event)
    if (!drop || drop.group !== drop.initialGroup) return

    let section: FieldSection = SECTION_HIDDEN
    if (drop.group === SECTION_VISIBLE) section = SECTION_VISIBLE

    applyOrder(moveToSlot(allIds, idsBySection[section], drop.id, drop.index))
  }

  // "Move" by click: one position within its own section.
  function moveField(id: string, section: FieldSection, step: -1 | 1): void {
    applyOrder(moveByStep(allIds, idsBySection[section], id, step))
  }

  function handleSave(): void {
    const ids = [...visibleFields, ...hiddenFields].map((f) => f._id)
    onSaveOrder(visibilityKey, ids)
    setHasChanges(false)
  }

  function handleToggleVisibility(field: WorkspaceFieldShowResponse): void {
    const currentValue = fieldVisibilityValue(
      field,
      visibilityKey,
      isParentListChild(field),
    )
    onToggleVisibility(field, visibilityKey, !currentValue)
  }

  function handleWidthChange(
    field: WorkspaceFieldShowResponse,
    newWidth: number,
  ): void {
    if (!widthKey) return
    onChangeWidth(field, widthKey, newWidth)
  }

  function renderField(
    field: WorkspaceFieldShowResponse,
    index: number,
    section: FieldSection,
  ): React.JSX.Element {
    let onWidthChange: ((width: number) => void) | undefined
    if (widthKey) {
      onWidthChange = (width: number): void => handleWidthChange(field, width)
    }
    return (
      <SortableManagementItem
        key={field._id}
        field={field}
        index={index}
        count={idsBySection[section].length}
        onMove={(step): void => moveField(field._id, section, step)}
        section={section}
        dimmed={section === SECTION_HIDDEN}
        disabled={isSavingOrder}
        visibilityKey={visibilityKey}
        isParentListChild={isParentListChild(field)}
        widthKey={widthKey}
        editLink={editFieldLink(field._id)}
        onToggleVisibility={(): void => handleToggleVisibility(field)}
        onWidthChange={onWidthChange}
        isTogglingVisibility={togglingFieldId === field._id}
        isChangingWidth={changingWidthFieldId === field._id}
      />
    )
  }

  // Visible and hidden ones sort each in their own block: the eye switches blocks.
  function renderSection(
    title: string,
    sectionFields: ReadonlyArray<WorkspaceFieldShowResponse>,
    section: FieldSection,
  ): React.JSX.Element {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase text-muted-foreground">
          {title}
        </p>
        <div className="flex flex-col gap-2">
          {sectionFields.map((field, index) =>
            renderField(field, index, section),
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <DragDropProvider
        plugins={DND_PLUGINS}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-col gap-4">
          {visibleFields.length > 0 &&
            renderSection(
              m.fields_management_visible(),
              visibleFields,
              SECTION_VISIBLE,
            )}

          {visibleFields.length > 0 && hiddenFields.length > 0 && <Separator />}

          {hiddenFields.length > 0 &&
            renderSection(
              m.fields_management_hidden(),
              hiddenFields,
              SECTION_HIDDEN,
            )}
        </div>
      </DragDropProvider>

      {orderedFields.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>
              {m.fields_field_management_no_field_registered_use_new()}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {hasChanges && (
        <Button
          className="w-full"
          disabled={!hasChanges || isSavingOrder}
          onClick={handleSave}
        >
          {isSavingOrder && <Spinner data-icon="inline-start" />}
          {m.fields_field_management_save_order()}
        </Button>
      )}
    </div>
  )
}

type TrashedListProps = {
  readonly excludeNative?: boolean
}

export function FieldManagementTrashedList({
  excludeNative,
}: TrashedListProps): React.JSX.Element | null {
  const {
    fields,
    onDeleteField,
    onRestoreField,
    editFieldLink,
    canDeleteField,
    deletingFieldId,
    restoringFieldId,
  } = useFieldManagement('FieldManagementTrashedList')

  const trashedFields = fields.filter(
    (f) => f.trashed && !(excludeNative && f.native),
  )

  if (trashedFields.length === 0) {
    return null
  }

  return (
    <ItemGroup className="gap-2">
      {trashedFields.map((field) => (
        <TrashedItem
          key={field._id}
          field={field}
          editLink={editFieldLink(field._id)}
          onDelete={() => onDeleteField(field)}
          onRestore={() => onRestoreField(field)}
          canDelete={canDeleteField}
          isDeleting={deletingFieldId === field._id}
          isRestoring={restoringFieldId === field._id}
        />
      ))}
    </ItemGroup>
  )
}
