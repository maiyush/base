import { CollisionPriority } from '@dnd-kit/abstract'
import { useDroppable } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import {
  ArrowsLeftRightIcon,
  DotsSixVerticalIcon,
  DotsThreeVerticalIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { badgeStyleFromColor, hexToRgb } from '#/lib/chip-color'
import type { CSSVariables } from '#/lib/cn'
import {
  KANBAN_CARD,
  KANBAN_COLUMN,
  columnHeaderStyleFromColor,
  columnStyleFromColor,
} from '#/lib/kanban-helpers'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldDropdownResponse } from '@lowcodejs/shared'

// Sentinel for "no sorting by field" (keeps the manual drag-drop order).
const MANUAL_SORT_VALUE = '__manual__'

const SORT_DIRECTION_OPTIONS = [
  {
    get label(): string {
      return m.views_kanban_sort_asc()
    },
    value: 'asc',
  },
  {
    get label(): string {
      return m.views_kanban_sort_desc()
    },
    value: 'desc',
  },
] as const

export type KanbanColumnSortFieldOption = {
  readonly label: string
  readonly value: string
}

export type KanbanListUpdate = {
  readonly label: string
  readonly color: string | null
  readonly sortField: string | null
  readonly sortDirection: 'asc' | 'desc' | null
}

export function KanbanColumn({
  option,
  index,
  columnCount,
  onMove,
  count,
  children,
  sortFieldOptions,
  onUpdate,
  isUpdating,
  onTransfer,
  locked = false,
}: {
  readonly option: WorkspaceFieldDropdownResponse
  /** Column position on the board: `useSortable` reorders by it. */
  readonly index: number
  /** How many columns on the board: the "move" button at the end is disabled. */
  readonly columnCount: number
  /** "Move" by click, the single-pointer alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly count: number
  readonly children: React.ReactNode
  readonly sortFieldOptions: ReadonlyArray<KanbanColumnSortFieldOption>
  readonly onUpdate: (optionId: string, update: KanbanListUpdate) => void
  readonly isUpdating?: boolean
  /**
   * Opens the bulk transfer of this column. Missing when whoever looks at the
   * board cannot edit records — without permission the item does not exist, instead
   * of existing disabled.
   */
  readonly onTransfer?: (optionId: string) => void
  /**
   * Locked list field: the API rejects changing the options (403 FIELD_LOCKED),
   * so the column does not offer itself for dragging.
   */
  readonly locked?: boolean
}): React.JSX.Element {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  // The section is two things in dnd kit: a sortable column (only accepts columns) and
  // the cards target in its body, with low priority so the card under the
  // pointer wins; it is through that target that an empty column receives cards
  // (_doc-lib/dnd-kit.md#react/guides/multiple-sortable-lists).
  const sectionRef = React.useRef<HTMLElement | null>(null)
  // Locked, it only stops dragging: it is still a target for the other columns. Without
  // `element` the draggable has no node, and `Accessibility` does not make the whole
  // section a button (`role`, `tabindex`) just for lacking a handle.
  let draggableElement: React.RefObject<HTMLElement | null> | undefined =
    sectionRef
  if (locked) draggableElement = undefined
  const { handleRef, isDragSource } = useSortable({
    id: option.id,
    index,
    type: KANBAN_COLUMN,
    accept: KANBAN_COLUMN,
    element: draggableElement,
    target: sectionRef,
    data: { label: option.label },
    disabled: { draggable: locked, droppable: false },
  })
  const { isDropTarget } = useDroppable({
    id: `${KANBAN_COLUMN}-body-${option.id}`,
    accept: KANBAN_CARD,
    collisionPriority: CollisionPriority.Low,
    element: sectionRef,
    data: { columnId: option.id, label: option.label },
  })

  const sortFieldId = React.useId()
  const sortDirectionId = React.useId()
  const [isEditing, setIsEditing] = React.useState(false)
  const [label, setLabel] = React.useState(option.label)
  const [color, setColor] = React.useState(option.color ?? '#64748b')
  const [sortField, setSortField] = React.useState(
    option.sortField ?? MANUAL_SORT_VALUE,
  )
  const [sortDirection, setSortDirection] = React.useState<'asc' | 'desc'>(
    option.sortDirection ?? 'asc',
  )

  // Syncs the form with the option every time the popover opens.
  function handleOpenChange(open: boolean): void {
    if (open) {
      setLabel(option.label)
      setColor(option.color ?? '#64748b')
      setSortField(option.sortField ?? MANUAL_SORT_VALUE)
      setSortDirection(option.sortDirection ?? 'asc')
    }
    setIsEditing(open)
  }

  const columnStyle = columnStyleFromColor(option.color)
  function computeScrollStyle(): React.CSSProperties | undefined {
    if (!option.color) return undefined
    const rgb = hexToRgb(option.color)
    if (!rgb) return undefined
    const vars: CSSVariables = {
      '--kanban-scroll-thumb': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`,
      '--kanban-scroll-thumb-hover': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`,
    }
    return vars
  }
  const scrollStyle = computeScrollStyle()

  function handleSave(): void {
    const nextLabel = label.trim()
    if (!nextLabel) return
    const useField = sortField !== MANUAL_SORT_VALUE
    let nextSortField: typeof sortField | null = null
    if (useField) nextSortField = sortField
    let nextSortDirection: typeof sortDirection | null = null
    if (useField) nextSortDirection = sortDirection
    onUpdate(option.id, {
      label: nextLabel,
      color,
      sortField: nextSortField,
      sortDirection: nextSortDirection,
    })
    setIsEditing(false)
  }

  const sortFieldItems = [
    { value: MANUAL_SORT_VALUE, label: m.views_kanban_sort_manual() },
    ...sortFieldOptions,
  ]

  // Automatic sorting hint: when the list has a sort field, the manual
  // drag-drop order is ignored; flags it in the header.
  const sortLabel = sortFieldOptions.find(
    (field) => field.value === option.sortField,
  )?.label
  const hasSort = Boolean(option.sortField) && Boolean(sortLabel)

  return (
    <section
      data-slot="kanban-column"
      data-testid={`kanban-column-${option.id}`}
      ref={sectionRef}
      style={columnStyle}
      data-dragging={isDragSource || undefined}
      data-drop-target={isDropTarget || undefined}
      className="w-72 shrink-0 snap-start rounded-md border bg-muted/40 overflow-hidden flex flex-col h-full min-h-0 data-dragging:opacity-80 data-drop-target:ring-2 data-drop-target:ring-ring/50"
    >
      <div
        className="flex items-center gap-2 border-b px-4 py-3"
        style={columnHeaderStyleFromColor(option.color)}
      >
        {/*
          `min-w-0` lets the title shrink below its text width: without it a
          long list name pushed the count and the actions over the title.
        */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {!locked && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-auto p-0 cursor-grab text-muted-foreground hover:bg-transparent hover:text-foreground"
              aria-label={m.views_kanban_column_drag_list({
                label: option.label,
              })}
              ref={handleRef}
            >
              <DotsSixVerticalIcon />
            </Button>
          )}
          {!locked && (
            <MoveButtons
              item={option.label}
              index={index}
              count={columnCount}
              axis="horizontal"
              onMove={onMove}
              className="shrink-0"
            />
          )}
          <Popover
            open={isEditing}
            onOpenChange={handleOpenChange}
          >
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-w-0 flex-1 shrink flex-col items-start gap-0 p-0 text-left hover:bg-transparent cursor-pointer"
                  title={m.views_kanban_column_configure_list()}
                />
              }
            >
              <span
                data-slot="kanban-column-label"
                className="w-full truncate text-base font-semibold"
                title={option.label}
              >
                {option.label}
              </span>
              {hasSort && (
                <span className="flex w-full min-w-0 items-center gap-1 text-meta font-normal text-muted-foreground">
                  {option.sortDirection === 'desc' && <SortDescendingIcon />}
                  {option.sortDirection !== 'desc' && <SortAscendingIcon />}
                  <span className="truncate">{sortLabel}</span>
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="gap-3"
            >
              <FieldGroup className="gap-3">
                <Field className="gap-1.5">
                  <FieldLabel htmlFor={`kanban-list-name-${option.id}`}>
                    {m.common_name()}
                  </FieldLabel>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`kanban-list-name-${option.id}`}
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          handleSave()
                        }
                      }}
                      ref={focusOnMount}
                    />
                    <Input
                      type="color"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="h-9 w-10 shrink-0 rounded border bg-transparent p-0"
                      aria-label={m.views_kanban_column_list_color()}
                    />
                  </div>
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel htmlFor={sortFieldId}>
                    {m.views_kanban_column_sort()}
                  </FieldLabel>
                  <Select
                    items={sortFieldItems}
                    value={sortField}
                    onValueChange={setSortField}
                  >
                    <SelectTrigger
                      id={sortFieldId}
                      className="w-full"
                    >
                      <SelectValue
                        placeholder={m.views_kanban_column_select_field()}
                      />
                    </SelectTrigger>
                    <SelectContent />
                  </Select>
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel htmlFor={sortDirectionId}>
                    {m.views_kanban_column_direction()}
                  </FieldLabel>
                  <Select
                    items={SORT_DIRECTION_OPTIONS}
                    value={sortDirection}
                    onValueChange={(value) => {
                      if (value === 'asc' || value === 'desc') {
                        setSortDirection(value)
                      }
                    }}
                    disabled={sortField === MANUAL_SORT_VALUE}
                  >
                    <SelectTrigger
                      id={sortDirectionId}
                      className="w-full"
                    >
                      <SelectValue
                        placeholder={m.views_kanban_column_select_direction()}
                      />
                    </SelectTrigger>
                    <SelectContent />
                  </Select>
                </Field>
              </FieldGroup>

              <div className="flex justify-end gap-2 pt-1">
                <PopoverClose
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                    />
                  }
                >
                  {m.common_cancel()}
                </PopoverClose>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  disabled={isUpdating || !label.trim()}
                >
                  {isUpdating && <Spinner data-icon="inline-start" />}
                  {m.common_save()}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Badge
            variant="outline"
            style={badgeStyleFromColor(option.color)}
          >
            {count}
          </Badge>

          {/*
            A single item, not an actions menu: renaming and changing color already live
            in the title popover, and "delete list" is left out on purpose —
            it is destructive and does not exist today.
          */}
          {onTransfer && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="cursor-pointer text-muted-foreground"
                    title={m.views_kanban_column_list_actions()}
                    aria-label={m.views_kanban_column_actions_list({
                      label: option.label,
                    })}
                  />
                }
              >
                <DotsThreeVerticalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    disabled={count === 0}
                    onClick={() => onTransfer(option.id)}
                  >
                    <ArrowsLeftRightIcon />
                    <span>{m.views_kanban_column_transfer_cards()}</span>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <div
        className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 px-2 pb-2 pt-2 flex-1 min-h-0 overflow-y-auto kanban-scroll"
        style={scrollStyle}
      >
        {children}
      </div>
    </section>
  )
}
