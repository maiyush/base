import type { Data, UniqueIdentifier } from '@dnd-kit/abstract'
import {
  Accessibility,
  PointerActivationConstraints,
  PointerSensor,
} from '@dnd-kit/dom'
import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/dom'
import { arrayMove, move } from '@dnd-kit/helpers'
import type { DragDropProvider } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import type { ComponentProps } from 'react'

import { m } from '#/paraglide/messages.js'

type ProviderProps = ComponentProps<typeof DragDropProvider>
type DndPlugins = NonNullable<ProviderProps['plugins']>
type DndSensors = NonNullable<ProviderProps['sensors']>

// What the announcement and `dragData` read from the dragged item or the target. `index` only
// exists on the sortable item (`useSortable`).
type DragEntity = {
  readonly id: UniqueIdentifier
  readonly data: Data
  readonly index?: number
}

/**
 * A text value the dragged item carries in the `useSortable`/
 * `useDraggable` `data`. dnd kit's `data` is `Record<string, any>`: read here as
 * `unknown` and narrowed, the `any` does not leak through the drag handler
 * (_doc-lib/dnd-kit.md#react/hooks/use-sortable).
 */
export function dragData(
  entry: DragEntity | null | undefined,
  key: string,
): string | undefined {
  const value: unknown = entry?.data[key]
  if (typeof value === 'string') return value
  return undefined
}

/**
 * The list in the order after the drop, or `null` when nothing changed
 * (canceled, dropped in place, outside the list). `move` reads the sortable item
 * `index`: during the drag source and target are the same element
 * (_doc-lib/dnd-kit.md#react/guides/sortable-state-management).
 */
export function reorderOnDrop<T extends { readonly id: UniqueIdentifier }>(
  items: ReadonlyArray<T>,
  event: DragEndEvent,
): Array<T> | null {
  const current = [...items]
  const next = move(current, event)
  if (next === current) return null
  return next
}

/** The dropped sortable item: id, new position and source and target group (list). */
export type SortableDrop = {
  readonly id: string
  readonly initialIndex: number
  readonly index: number
  readonly initialGroup: UniqueIdentifier | undefined
  readonly group: UniqueIdentifier | undefined
}

/**
 * What the drop of a sortable item changed, or `null` when nothing changed
 * (canceled, dropped in place, or the dragged item is not from a sortable list).
 * `isSortable` is the type guard to reach `index`
 * (_doc-lib/dnd-kit.md#react/guides/sortable-state-management).
 */
export function sortableDrop(event: DragEndEvent): SortableDrop | null {
  if (event.canceled) return null
  const { source } = event.operation
  if (!isSortable(source)) return null
  if (
    source.initialIndex === source.index &&
    source.initialGroup === source.group
  ) {
    return null
  }
  return {
    id: String(source.id),
    initialIndex: source.initialIndex,
    index: source.index,
    initialGroup: source.initialGroup,
    group: source.group,
  }
}

/**
 * Moves `item` in `all` to the place of whoever held position `toIndex` in
 * `slots`, the part of `all` that was on screen (only the visible columns, only the
 * item's section). `null` when nothing changes.
 */
export function moveToSlot<T>(
  all: ReadonlyArray<T>,
  slots: ReadonlyArray<T>,
  item: T,
  toIndex: number,
): Array<T> | null {
  const target = slots[toIndex]
  if (target === undefined) return null
  const from = all.indexOf(item)
  const to = all.indexOf(target)
  if (from === -1 || to === -1 || from === to) return null
  return arrayMove([...all], from, to)
}

/**
 * The click "move" action, the single-pointer alternative to dragging
 * (`frontend.md` §10.10): `item` goes one position back (`-1`) or
 * forward (`1`) among the screen `slots`, and the new order comes out in `all`. `null` at the
 * edge or without the item.
 */
export function moveByStep<T>(
  all: ReadonlyArray<T>,
  slots: ReadonlyArray<T>,
  item: T,
  step: -1 | 1,
): Array<T> | null {
  const index = slots.indexOf(item)
  if (index === -1) return null
  return moveToSlot(all, slots, item, index + step)
}

/**
 * Takes `item` out of `from` and puts it in `to` at position `toIndex` (past the end
 * becomes the end): the card that changes columns. `null` if the item is not in `from`.
 */
export function transferItem<T>(
  from: ReadonlyArray<T>,
  to: ReadonlyArray<T>,
  item: T,
  toIndex: number,
): { readonly from: Array<T>; readonly to: Array<T> } | null {
  const fromIndex = from.indexOf(item)
  if (fromIndex === -1) return null
  const nextTo = [...to]
  nextTo.splice(Math.min(toIndex, nextTo.length), 0, item)
  return { from: from.filter((_, index) => index !== fromIndex), to: nextTo }
}

/**
 * Item name for the screen reader: the `label` `useSortable` carries in
 * `data`, or the list position. The dnd kit default read the raw id in English
 * ("Picked up draggable item 6ac3...").
 */
function nameOf(item: DragEntity | null | undefined): string {
  const label = dragData(item, 'label')
  if (label?.trim()) return `"${label}"`
  if (item?.index !== undefined) {
    return m.kit_dnd_item_position({ position: item.index + 1 })
  }
  return m.kit_dnd_item()
}

/**
 * The announcement target. In a sortable list the DOM is reordered during the drag,
 * and target and source become the same element: what is announced is the new position
 * (_doc-lib/dnd-kit.md#react/guides/sortable-state-management).
 */
function targetOf(
  source: DragEntity,
  target: DragEntity | null | undefined,
): string {
  if (target?.id === source.id && source.index !== undefined) {
    return m.kit_dnd_item_position({ position: source.index + 1 })
  }
  return nameOf(target)
}

/** The drag announcements, in the current language (`i18n.md` §2). */
export const DND_ANNOUNCE = {
  pickedUp(source: DragEntity): string {
    return m.kit_dnd_picked_up({ item: nameOf(source) })
  },
  over(source: DragEntity, target: DragEntity | null | undefined): string {
    if (!target) return m.kit_dnd_outside({ item: nameOf(source) })
    return m.kit_dnd_over({
      item: nameOf(source),
      target: targetOf(source, target),
    })
  },
  dropped(
    source: DragEntity,
    target: DragEntity | null | undefined,
    canceled: boolean,
  ): string {
    if (canceled) return m.kit_dnd_canceled({ item: nameOf(source) })
    if (!target) return m.kit_dnd_dropped_outside({ item: nameOf(source) })
    return m.kit_dnd_dropped_over({
      item: nameOf(source),
      target: targetOf(source, target),
    })
  },
}

/**
 * The `plugins` of every app `DragDropProvider`: `Accessibility` with the
 * announcements and instructions in the current language. Function form, so as not to lose
 * auto-scroll and the rest of the defaults (_doc-lib/dnd-kit.md#react/components/drag-drop-provider,
 * `frontend.md` §10.10). The plugin reads the messages when the provider mounts.
 */
export const DND_PLUGINS: DndPlugins = (defaults) => [
  ...defaults,
  Accessibility.configure({
    announcements: {
      dragstart: ({ operation: { source } }: DragStartEvent) => {
        if (!source) return undefined
        return DND_ANNOUNCE.pickedUp(source)
      },
      dragover: ({ operation: { source, target } }: DragOverEvent) => {
        if (!source) return undefined
        return DND_ANNOUNCE.over(source, target)
      },
      dragend: ({ operation: { source, target }, canceled }: DragEndEvent) => {
        if (!source) return undefined
        return DND_ANNOUNCE.dropped(source, target, canceled)
      },
    },
    screenReaderInstructions: {
      // Getter: the text comes out in the reader's language, not the module import's.
      get draggable(): string {
        return m.kit_dnd_instructions()
      },
    },
  }),
]

/**
 * The sensors of every sortable list: the default ones (pointer and keyboard), with
 * the pointer only becoming a drag after `distance` pixels. Without that, a click
 * on a button inside the item already started dragging. Function form: the array
 * would drop the `KeyboardSensor` (_doc-lib/dnd-kit.md#react/guides/sensors).
 */
export function dndSensors(distance: number): DndSensors {
  return (defaults) => [
    ...defaults.filter((sensor) => sensor !== PointerSensor),
    PointerSensor.configure({
      activationConstraints: [
        new PointerActivationConstraints.Distance({ value: distance }),
      ],
    }),
  ]
}

/**
 * Remembers where the dragged node sits in the DOM and puts it back there.
 * `OptimisticSortingPlugin` moves the node to the column it was dropped on and
 * leaves it there; React still believes it is under the source column, and the
 * re-render that follows the drop fails on `removeChild`. Putting the node back
 * before the state changes leaves React and the DOM agreeing, and React then moves
 * the card itself (_doc-lib/dnd-kit.md#react/guides/sortable-state-management).
 */
export class DragDomOrigin {
  private element: Element | null = null
  private parent: ParentNode | null = null
  private next: ChildNode | null = null

  capture(element: Element | undefined): void {
    this.element = element ?? null
    this.parent = element?.parentNode ?? null
    this.next = element?.nextSibling ?? null
  }

  /** Drops what was captured; the plugin puts back a canceled drag by itself. */
  clear(): void {
    this.capture(undefined)
  }

  restore(): void {
    const { element, parent, next } = this
    this.clear()
    if (!element || !parent) return
    if (element.parentNode === parent) return
    let reference: ChildNode | null = null
    if (next?.parentNode === parent) reference = next
    parent.insertBefore(element, reference)
  }
}

export function createDragDomOrigin(): DragDomOrigin {
  return new DragDomOrigin()
}
