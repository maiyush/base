import {
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
} from '@dnd-kit/dom'
import { useSortable } from '@dnd-kit/react/sortable'
import { DotsSixVerticalIcon, UserPlusIcon } from '@phosphor-icons/react'
import React from 'react'

import { MoveButtons } from '#/components/common/move-buttons'
import { AttachmentContextMenu } from '#/components/common/multi-file-upload'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
} from '#/components/ui/progress'
import {
  KANBAN_CARD,
  getAttachmentStorages,
  getMembersFromRow,
  getProgressValue,
  getTitleValue,
} from '#/lib/kanban-helpers'
import type { FieldMap, KanbanEditTarget } from '#/lib/kanban-helpers'
import { refInitials } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  Merge,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { AttachmentPreview } from './kanban-field-group-editor'
import { TableRowDateCell } from '../table-cells/table-row-date-cell'

const MAX_CARD_ATTACHMENTS = 4
const MAX_CARD_MEMBERS = 3

/**
 * The members initials, up to `max`, and the "+N" of the rest. The same group on the
 * kanban card and on the gantt (bar and panel), changing the limit and the size.
 */
export function MemberAvatars({
  members,
  max,
  className,
  avatarSize,
  avatarClassName,
  fallbackClassName,
  countClassName,
}: {
  readonly members: ReadonlyArray<AdministratorUserShowResponse | string>
  readonly max: number
  readonly className?: string
  readonly avatarSize?: 'sm'
  readonly avatarClassName?: string
  readonly fallbackClassName?: string
  readonly countClassName?: string
}): React.JSX.Element {
  return (
    <AvatarGroup className={className}>
      {members.slice(0, max).map((member, index) => (
        <Avatar
          key={index}
          size={avatarSize}
          className={avatarClassName}
        >
          <AvatarFallback className={fallbackClassName}>
            {refInitials(member)}
          </AvatarFallback>
        </Avatar>
      ))}
      {members.length > max && (
        <AvatarGroupCount className={countClassName}>
          +{members.length - max}
        </AvatarGroupCount>
      )}
    </AvatarGroup>
  )
}

/**
 * What `MemberAvatars` shows, as text ("AB CD +2"): the button that wraps the
 * avatars carries it in its name, so whoever drives by voice can say what
 * they see (WCAG 2.5.3, axe `label-content-name-mismatch`).
 */
export function memberAvatarsText(
  members: ReadonlyArray<AdministratorUserShowResponse | string>,
  max: number,
): string {
  const shown = members.slice(0, max).map((member) => refInitials(member))
  if (members.length > max) shown.push('+'.concat(String(members.length - max)))
  return shown.join(' ')
}

export type KanbanCardProps = {
  readonly row: WorkspaceRowShowResponse
  readonly fields: FieldMap
  readonly onClick: () => void
  readonly onFieldClick?: (field: KanbanEditTarget) => void
}

export function KanbanCard({
  row,
  fields,
  onClick,
  onFieldClick,
}: KanbanCardProps): React.JSX.Element {
  const title = getTitleValue(row, fields.title)
  const progress = getProgressValue(row, fields.progress)
  const members = getMembersFromRow(row, fields.members)
  const attachments = getAttachmentStorages(row, fields.attachments)
  const visibleAttachments = attachments.slice(0, MAX_CARD_ATTACHMENTS)
  const hiddenAttachmentsCount = attachments.length - visibleAttachments.length

  // An empty field does not show on the card: "Inicio: -" and "Progresso 0%" of a card
  // without date or progress were just noise. The card dialog still has everything.
  const dates: Array<{
    target: 'start' | 'due'
    label: string
    field: WorkspaceFieldShowResponse
  }> = []
  if (fields.startDate && row[fields.startDate.slug]) {
    dates.push({
      target: 'start',
      label: m.views_kanban_card_start_label(),
      field: fields.startDate,
    })
  }
  if (fields.dueDate && row[fields.dueDate.slug]) {
    dates.push({
      target: 'due',
      label: m.views_kanban_card_due_label(),
      field: fields.dueDate,
    })
  }

  const handleFieldClick = (
    fieldType: KanbanEditTarget,
    event: React.MouseEvent,
  ): void => {
    event.stopPropagation()
    onFieldClick?.(fieldType)
  }

  // The whole card is a drag area, and these buttons live inside it. Without
  // blocking `pointerdown` here, a slide over the date or the avatars starts
  // dragging the card instead of opening the dialog focused on the field.
  const stopDragStart = (event: React.PointerEvent): void => {
    event.stopPropagation()
  }

  const avatars = (
    <MemberAvatars
      members={members}
      max={MAX_CARD_MEMBERS}
      avatarSize="sm"
      fallbackClassName="text-meta"
      countClassName="text-meta"
    />
  )

  // The whole card opens the record, but dates and members open the same dialog
  // already focused on the field; they are distinct actions inside the same area. Interactive
  // inside interactive is invalid HTML (the parser closes the outer <button> on
  // meeting the inner one, and SSR hydration diverges), so the card trigger
  // is a SIBLING overlay: `pointer-events-none` on the content gives the
  // click back to the overlay, and each own action reenables the pointer on itself.
  return (
    <div
      data-slot="kanban-card"
      data-testid={`kanban-card-${row._id}`}
      className="relative rounded-md border bg-background shadow-sm hover:shadow-md transition"
    >
      <Button
        type="button"
        variant="ghost"
        onClick={onClick}
        aria-label={m.views_kanban_card_open({ title })}
        // The area that drags the card (`blocksCardDrag`).
        data-card-open
        className="absolute inset-0 h-auto rounded-md p-0 hover:bg-transparent cursor-pointer"
      />

      <div className="pointer-events-none relative p-3 text-left">
        {row.status === 'draft' && (
          <Badge
            variant="warning"
            className="mb-1"
          >
            {m.common_draft()}
          </Badge>
        )}
        {/* In the sortable card the drag handle and the move arrows sit over the
            top-right corner (the arrows on hover/focus on desktop, always on touch).
            The title keeps out of their way at all times: making room only on
            hover would reflow the card under the pointer. */}
        <div className="text-sm font-semibold line-clamp-2 wrap-break-word in-data-[slot=kanban-sortable-card]:pr-20">
          {title}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          {/* The card is as wide as its column at any viewport: the two dates
              go side by side only when the card has room for the whole date,
              which a fixed `grid-cols-2` cut to "02/11/2..." (`frontend.md`
              §10.4; _doc-lib/tailwindcss.md#responsive-design, container
              queries). */}
          <div className="@container min-w-0 flex-1 text-xs text-muted-foreground">
            <div className="grid gap-1 @xs:grid-cols-2 @xs:gap-2">
              {dates.map(({ target, label, field }) => (
                <Button
                  key={target}
                  type="button"
                  variant="ghost"
                  onClick={(e) => handleFieldClick(target, e)}
                  onPointerDown={stopDragStart}
                  className="pointer-events-auto h-auto min-w-0 justify-start gap-0 whitespace-normal rounded-sm p-0 text-left text-xs font-normal hover:bg-transparent hover:text-current hover:underline"
                >
                  <span className="mr-1">{label}</span>
                  <TableRowDateCell
                    row={row}
                    field={field}
                  />
                </Button>
              ))}
            </div>
          </div>
          {fields.members && (
            <Button
              type="button"
              variant="ghost"
              className="pointer-events-auto h-auto gap-0 rounded-full p-0 hover:bg-transparent"
              aria-label={
                (members.length > 0 &&
                  m.views_kanban_card_edit_members_named({
                    members: memberAvatarsText(members, MAX_CARD_MEMBERS),
                  })) ||
                m.views_kanban_card_edit_members()
              }
              onClick={(e) => handleFieldClick('members', e)}
              onPointerDown={stopDragStart}
            >
              {avatars}
              {/* Without a member the button was empty, 0 px wide and without a target. */}
              {members.length === 0 && (
                <span className="flex size-6 items-center justify-center rounded-full border border-dashed text-muted-foreground">
                  <UserPlusIcon />
                </span>
              )}
            </Button>
          )}
          {!fields.members && avatars}
        </div>

        {progress !== null && (
          <Progress
            value={progress}
            className="mt-3 gap-1"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <ProgressLabel className="text-xs font-normal">
                {m.views_kanban_card_progress()}
              </ProgressLabel>
              <span>{progress}%</span>
            </div>
            <ProgressTrack className="h-2">
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}
      </div>

      {attachments.length > 0 && (
        <div
          className="relative flex flex-wrap items-center gap-1.5 px-3 pb-3"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {visibleAttachments.map((storage) => (
            <AttachmentContextMenu
              key={storage._id}
              storage={storage}
            >
              <a
                href={storage.url}
                target="_blank"
                rel="noopener noreferrer"
                // The browser native link drag stole the gesture from
                // dnd-kit now that the whole card is a drag area.
                draggable={false}
                className="shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <AttachmentPreview
                  storage={storage}
                  className="size-10"
                />
              </a>
            </AttachmentContextMenu>
          ))}
          {hiddenAttachmentsCount > 0 && (
            <span className="text-xs text-muted-foreground">
              +{hiddenAttachmentsCount}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

// The whole card drags by pointer (`activatorElements` is the card
// element), and the open overlay `pointerdown` bubbles up to it. Click and
// drag share the same surface, and what tells them apart is the minimum distance:
// below it dnd kit does not even activate and the `click` reaches React. The keyboard only
// drags through the handle (`handle`), which is where `Accessibility` puts `role`,
// `tabindex` and the description: on the whole card it would be a button inside a button, and the
// Enter of "Abrir <title>" would become a drag start
// (_doc-lib/dnd-kit.md#react/guides/sensors).
/**
 * Whether a `pointerdown` on `target` must not start a card drag. The default
 * of dnd kit refuses any interactive element outside the handle, and the
 * "Abrir" overlay (a `<button>` over the whole card) made every pointer drag
 * fail outside the handle. The overlay and plain content drag; the card's own
 * actions (dates, members, move, attachments) keep their click
 * (_doc-lib/dnd-kit.md#react/guides/sensors, `preventActivation`).
 */
export function blocksCardDrag(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const interactive = target.closest(
    'button, a[href], input, textarea, select, [role="button"]',
  )
  if (!interactive) return false
  return !interactive.hasAttribute('data-card-open')
}

const CARD_SENSORS = [
  PointerSensor.configure({
    activatorElements: (source) => [source.element],
    preventActivation: (event, source) => {
      // The handle always drags; elsewhere, only the overlay and plain content.
      if (
        event.target instanceof Node &&
        source.handle?.contains(event.target)
      ) {
        return false
      }
      return blocksCardDrag(event.target)
    },
    activationConstraints: [
      new PointerActivationConstraints.Distance({ value: 10 }),
    ],
  }),
  KeyboardSensor,
]

export function KanbanSortableCard({
  row,
  fields,
  onClick,
  onFieldClick,
  columnId,
  index,
  count,
  onMove,
}: Merge<
  KanbanCardProps,
  {
    readonly columnId: string
    readonly index: number
    /** How many cards in the column: the "move" button at the end is disabled. */
    readonly count: number
    /** "Move" by click within the column. */
    readonly onMove: (step: -1 | 1) => void
  }
>): React.JSX.Element {
  const title = getTitleValue(row, fields.title)
  // A card only drops on a card (`accept`); an empty column receives through its body
  // target (`kanban-column.tsx`). The `group` is the column: the `index` counts within it.
  const { ref, handleRef, isDragSource } = useSortable({
    id: row._id,
    index,
    group: columnId,
    type: KANBAN_CARD,
    accept: KANBAN_CARD,
    sensors: CARD_SENSORS,
    // The `label` is the name the drag announcement reads (`lib/dnd.ts`).
    data: { label: title },
  })

  //
  // `content-visibility: auto`: the board draws every card, without
  // virtualization, and the browser painted and recalculated layout for whoever is off
  // screen. Measured on "Tarefas" of net.ooinfo.org.br (294 cards, 224 in a
  // single column, 25 thousand px tall): scrolling the column dropped to ~55 FPS and the
  // board horizontally to ~66, with frames of up to 37 ms; with the property,
  // 240 and 190 FPS, and the page layout recalc from 34 ms to ~5 ms.
  //
  // `contain-intrinsic-block-size` (`auto` + the average card height) is
  // what reserves the space of a card not drawn yet. Without it the column
  // shrinks, the scrollbar jumps and dnd-kit measures off-screen cards
  // with zero height, missing the drag target. `auto` starts using the real
  // height as soon as the card is drawn once.
  return (
    // dnd kit wrapper, presentation only: the focus target is the handle.
    <div
      role="presentation"
      data-slot="kanban-sortable-card"
      data-testid={`kanban-sortable-card-${row._id}`}
      ref={ref}
      data-dragging={isDragSource || undefined}
      className="group/card relative [content-visibility:auto] [contain-intrinsic-block-size:auto_100px] data-dragging:opacity-70"
    >
      {/* "Move" by click, the single-pointer alternative to dragging; on
          desktop it only shows on card hover/focus. */}
      <MoveButtons
        item={title}
        index={index}
        count={count}
        onMove={onMove}
        className="absolute right-7 top-1 z-raised rounded bg-background/90 md:opacity-0 md:group-hover/card:opacity-100 md:focus-within:opacity-100"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.views_kanban_card_drag_card({ title })}
        data-drag-handle
        className="absolute right-1 top-1 z-raised size-auto rounded p-1 cursor-grab text-muted-foreground hover:bg-transparent hover:text-foreground"
        ref={handleRef}
      >
        <DotsSixVerticalIcon />
      </Button>
      <KanbanCard
        row={row}
        fields={fields}
        onClick={onClick}
        onFieldClick={onFieldClick}
      />
    </div>
  )
}
