import { RestrictToHorizontalAxis } from '@dnd-kit/abstract/modifiers'
import { useSortable } from '@dnd-kit/react/sortable'
import { DotsSixVerticalIcon } from '@phosphor-icons/react'
import type { Header } from '@tanstack/react-table'

import { MoveButtons } from '#/components/common/move-buttons'
import { Button } from '#/components/ui/button'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { m } from '#/paraglide/messages.js'

type DataTableDraggableHeaderProps<TData extends object> = {
  readonly header: Header<DataTableFeatures, TData, unknown>
  /** How many visible columns: the button at the edge is disabled. */
  readonly count: number
  /** "Move" by click, the single-pointer alternative to dragging. */
  readonly onMove: (step: -1 | 1) => void
  readonly children: React.ReactNode
}

export function DataTableDraggableHeader<TData extends object>({
  header,
  count,
  onMove,
  children,
}: DataTableDraggableHeaderProps<TData>): React.JSX.Element {
  const canDrag = header.column.getCanHide()
  const isPinned = header.column.getIsPinned()
  const label = header.column.columnDef.meta?.label ?? header.column.id

  // `index` among the visible columns, the same count as the table's `onDragEnd`;
  // only the handle starts the drag, and it is where the keyboard activates
  // (_doc-lib/dnd-kit.md#react/hooks/use-sortable, #react/guides/modifiers).
  const draggable = canDrag && !isPinned
  const { ref, targetRef, handleRef, isDragSource } = useSortable({
    id: header.column.id,
    index: header.column.getIndex(),
    disabled: !draggable,
    data: { label },
    modifiers: [RestrictToHorizontalAxis],
  })
  // Without a handle, `Accessibility` would make the header itself the drag button
  // (`role`, `tabindex`), even when disabled: the pinned column is only a target.
  let nodeRef = targetRef
  if (draggable) nodeRef = ref

  return (
    <div
      data-slot="data-table-draggable-header"
      ref={nodeRef}
      data-dragging={isDragSource || undefined}
      className="flex items-center gap-0.5 data-dragging:opacity-50"
    >
      {draggable && (
        <Button
          aria-label={m.kit_table_draggable_header_drag_column({ label })}
          type="button"
          variant="ghost"
          size="icon-xs"
          data-testid={`drag-handle-${header.column.id}`}
          // A short column title (under 44 px) widens its touch area to both
          // sides and covered this handle, so the drag never started
          // (VIEW-LIST-01). `relative z-raised` puts the handle on top, and
          // `after:hidden` keeps that to the drawn handle: its own 44 px area
          // would take the title click instead. Touch moves the column by the
          // move buttons, the keyboard by the handle itself.
          className="relative z-raised -ml-1 size-auto cursor-grab after:hidden rounded p-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
          ref={handleRef}
        >
          <DotsSixVerticalIcon className="text-muted-foreground" />
        </Button>
      )}
      {children}
      {draggable && (
        <MoveButtons
          item={label}
          index={header.column.getIndex()}
          count={count}
          axis="horizontal"
          onMove={onMove}
          // Invisible is also unclickable: at opacity 0 these still took the
          // click meant for the column options next to them (ROW-12).
          className="pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
        />
      )}
    </div>
  )
}

type DataTableResizeHandleProps<TData extends object> = {
  readonly header: Header<DataTableFeatures, TData, unknown>
}

export function DataTableResizeHandle<TData extends object>({
  header,
}: DataTableResizeHandleProps<TData>): React.JSX.Element {
  // `z-raised`: the next column's drag handle has a 44 px touch area
  // (`after:min-w-11`) that comes later in the DOM and covered this handle, so
  // the mouse could not resize (CMP-14a).
  return (
    <div
      role="presentation"
      data-slot="data-table-resize-handle"
      data-testid="resize-handle"
      onMouseDown={header.getResizeHandler()}
      onTouchStart={header.getResizeHandler()}
      onDoubleClick={() => header.column.resetSize()}
      data-resizing={header.column.getIsResizing()}
      // `z-lifted`, one step over the drag handle (`z-raised`): the next column's
      // handle and its touch area start right where this edge is (VIEW-LIST-01).
      className="absolute right-0 top-0 z-lifted h-full w-1 cursor-col-resize touch-none select-none opacity-0 group-hover:opacity-100 hover:bg-primary/50 data-[resizing=true]:bg-primary data-[resizing=true]:opacity-100"
    />
  )
}
