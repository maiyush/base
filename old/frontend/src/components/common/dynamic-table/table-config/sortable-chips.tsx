import { DragDropProvider } from '@dnd-kit/react'
import type { DragEndEvent } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import { DotsSixVerticalIcon, XIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { DND_PLUGINS, dndSensors, moveByStep, reorderOnDrop } from '#/lib/dnd'
import { m } from '#/paraglide/messages.js'

/**
 * Reorderable chips (dnd kit, with click "move" as an alternative to
 * dragging), with editable color and label per chip. It does not come from the
 * shadcn registry: it lived in `ui/combobox.tsx` and moves up to the common kit
 * (_standards/frontend.md §6, "component that did not come from the registry").
 */
// At module level: a new function on every render would reconfigure the sensors.
const CHIP_DRAG_SENSORS = dndSensors(5)

type SortableChipItem = {
  readonly id: string
  readonly label: string
}

type SortableChipsProps = {
  readonly items: ReadonlyArray<SortableChipItem>
  readonly onReorder: (items: Array<SortableChipItem>) => void
  readonly onRemove?: (id: string) => void
  readonly disabled?: boolean
  readonly className?: string
  readonly children?: React.ReactNode
  readonly getItemColor?: (id: string) => string | undefined
  readonly onItemColorChange?: (id: string, color?: string) => void
  readonly onItemLabelChange?: (id: string, newLabel: string) => void
}

function SortableChips({
  items,
  onReorder,
  onRemove,
  disabled = false,
  className,
  children,
  getItemColor,
  onItemColorChange,
  onItemLabelChange,
}: SortableChipsProps): React.JSX.Element {
  function handleDragEnd(event: DragEndEvent): void {
    const next = reorderOnDrop(items, event)
    if (next) onReorder(next)
  }

  return (
    <DragDropProvider
      plugins={DND_PLUGINS}
      sensors={CHIP_DRAG_SENSORS}
      onDragEnd={handleDragEnd}
    >
      <div
        data-slot="combobox-sortable-chips"
        className={cn(
          'dark:bg-input/30 border-input',
          'focus-within:border-ring focus-within:ring-ring/50',
          'has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40',
          'has-aria-invalid:border-destructive dark:has-aria-invalid:border-destructive/50',
          'flex min-h-9 flex-wrap items-center gap-1.5',
          'rounded-md border bg-transparent bg-clip-padding px-1.5 py-1.5 text-sm shadow-xs',
          'transition-[color,box-shadow] focus-within:ring-[3px] has-aria-invalid:ring-[3px]',
          className,
        )}
      >
        {items.map((item, index) => {
          // casa: no ternary (typescript.md §13); the chip edits only with a handler
          let onLabelChange: ((newLabel: string) => void) | undefined
          if (onItemLabelChange) {
            onLabelChange = (newLabel): void =>
              onItemLabelChange(item.id, newLabel)
          }
          return (
            <SortableChip
              key={item.id}
              id={item.id}
              index={index}
              count={items.length}
              onMove={(step) => {
                const next = moveByStep(items, items, item, step)
                if (next) onReorder(next)
              }}
              label={item.label}
              onRemove={onRemove}
              disabled={disabled}
              color={getItemColor?.(item.id)}
              onColorChange={(color) => onItemColorChange?.(item.id, color)}
              onLabelChange={onLabelChange}
            />
          )
        })}
        {children}
      </div>
    </DragDropProvider>
  )
}

type SortableChipProps = {
  readonly id: string
  /** Position in the list: `useSortable` reorders by it. */
  readonly index: number
  /** How many chips: the "move" button at the edge is disabled. */
  readonly count: number
  /** "Move" by click, the single-pointer alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly label: string
  readonly onRemove?: (id: string) => void
  readonly disabled?: boolean
  readonly className?: string
  readonly color?: string
  readonly onColorChange?: (color?: string) => void
  readonly onLabelChange?: (newLabel: string) => void
}

function SortableChip({
  id,
  index,
  count,
  onMove,
  label,
  onRemove,
  disabled = false,
  className,
  color,
  onColorChange,
  onLabelChange,
}: SortableChipProps): React.JSX.Element {
  // Only the handle drags: the rest of the chip has color, editable label and remove.
  const { ref, handleRef, isDragSource } = useSortable({
    id,
    index,
    disabled,
    data: { label },
  })

  const colorInputRef = React.useRef<HTMLInputElement | null>(null)
  const editInputRef = React.useRef<HTMLInputElement | null>(null)
  const [isEditing, setIsEditing] = React.useState(false)
  const [editValue, setEditValue] = React.useState(label)

  const canPickColor = !!onColorChange && !disabled
  const canEditLabel = !!onLabelChange && !disabled

  const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    onColorChange?.(e.target.value)
  }

  const commitEdit = (): void => {
    const trimmed = editValue.trim()
    if (trimmed && trimmed !== label) {
      onLabelChange?.(trimmed)
    }
    setIsEditing(false)
  }

  const cancelEdit = (): void => {
    setEditValue(label)
    setIsEditing(false)
  }

  return (
    <div
      ref={ref}
      data-slot="combobox-sortable-chip"
      data-dragging={isDragSource || undefined}
      className={cn(
        'bg-muted text-foreground data-dragging:opacity-50',
        'flex h-5.5 w-fit items-center justify-center gap-0.5',
        'rounded-sm pl-1 pr-0 text-xs font-medium whitespace-nowrap',
        disabled && 'pointer-events-none cursor-not-allowed opacity-50',
        className,
      )}
    >
      <button
        type="button"
        className="cursor-grab active:cursor-grabbing p-0.5 opacity-50 hover:opacity-100"
        ref={handleRef}
        aria-label={m.kit_combobox_drag({ label })}
      >
        <DotsSixVerticalIcon className="size-3" />
      </button>
      <MoveButtons
        item={label}
        index={index}
        count={count}
        axis="horizontal"
        disabled={disabled}
        onMove={onMove}
        className="[&_button]:size-4"
      />

      {onColorChange && (
        <button
          type="button"
          className={cn(
            'mx-0.5 inline-flex items-center justify-center',
            'h-4 w-4 rounded-full border',
            'opacity-80 hover:opacity-100',
            disabled && 'pointer-events-none',
          )}
          onClick={(e) => {
            e.stopPropagation()
            if (!canPickColor) return
            colorInputRef.current?.click()
          }}
          title={color ?? m.kit_combobox_choose_color_2()}
          aria-label={m.kit_combobox_choose_color({ label })}
        >
          <span
            className="h-3 w-3 rounded-full"
            style={{ backgroundColor: color ?? 'transparent' }}
          />
        </button>
      )}

      {/* casa: no ternary (typescript.md §13) */}
      {isEditing && (
        <input
          ref={editInputRef}
          type="text"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') {
              e.preventDefault()
              commitEdit()
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              cancelEdit()
            }
          }}
          className="px-0.5 bg-transparent border-none outline-none text-xs font-medium w-16 min-w-0"
          aria-label={m.kit_combobox_rename({ label })}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the field opens on the user's double click; focus goes where they asked to type
          autoFocus
        />
      )}
      {!isEditing && (
        <span
          className={cn('px-0.5', canEditLabel && 'cursor-text')}
          onDoubleClick={(e) => {
            if (!canEditLabel) return
            e.stopPropagation()
            setEditValue(label)
            setIsEditing(true)
          }}
        >
          {label}
        </span>
      )}

      {onColorChange && (
        <input
          ref={colorInputRef}
          type="color"
          value={color ?? '#000000'}
          onChange={handleColorChange}
          className="absolute w-0 h-0 overflow-hidden opacity-0 pointer-events-none"
          tabIndex={-1}
        />
      )}

      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="size-5 p-0 opacity-50 hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation()
            onRemove(id)
          }}
          disabled={disabled}
          aria-label={m.kit_combobox_remove({ label })}
        >
          <XIcon className="pointer-events-none size-3" />
        </Button>
      )}
    </div>
  )
}

export { SortableChip, SortableChips }
export type { SortableChipItem }
