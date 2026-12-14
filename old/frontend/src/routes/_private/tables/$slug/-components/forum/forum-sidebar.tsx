import {
  AtIcon,
  ChatCircleIcon,
  HashIcon,
  LockKeyIcon,
  PencilIcon,
  PlusIcon,
  SidebarIcon,
  SidebarSimpleIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { DataTableEmpty } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type ForumSidebarProps = {
  readonly rows: ReadonlyArray<WorkspaceRowShowResponse>
  readonly activeRowId: string | null
  readonly channelField?: WorkspaceFieldShowResponse | null
  readonly canAddChannel: boolean
  readonly isOpen: boolean
  readonly onToggleOpen: () => void
  readonly onAddChannel: () => void
  readonly onSelectRow: (rowId: string) => void
  readonly canAccessRow: (row: WorkspaceRowShowResponse) => boolean
  readonly canManageRow: (row: WorkspaceRowShowResponse) => boolean
  readonly onEditRow: (row: WorkspaceRowShowResponse) => void
  readonly onDeleteRow: (row: WorkspaceRowShowResponse) => void
  readonly mentionCountByRowId?: Readonly<Record<string, number>>
}

export function ForumSidebar({
  rows,
  activeRowId,
  channelField,
  canAddChannel,
  isOpen,
  onToggleOpen,
  onAddChannel,
  onSelectRow,
  canAccessRow,
  canManageRow,
  onEditRow,
  onDeleteRow,
  mentionCountByRowId = {},
}: ForumSidebarProps): React.JSX.Element {
  return (
    <aside
      data-slot="forum-sidebar"
      data-testid="forum-sidebar"
      data-open={isOpen || undefined}
      className={cn(
        'group/forum-sidebar fixed left-0 top-0 bottom-0 z-overlay bg-background border-r h-svh flex flex-col relative md:sticky md:top-0 md:h-full md:inset-auto md:z-sticky',
        'w-10 transition-[width] duration-300 motion-reduce:transition-none data-open:w-64',
      )}
    >
      <div className="flex items-center justify-between px-2 py-2 group-data-open/forum-sidebar:border-b">
        {isOpen && (
          <>
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <ChatCircleIcon className="size-4" />
              <span>{m.views_forum_sidebar_channels()}</span>
            </div>
            <div className="flex items-center gap-1">
              {canAddChannel && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="cursor-pointer hover:bg-muted/60"
                  onClick={onAddChannel}
                  aria-label={m.views_forum_sidebar_add_channel()}
                >
                  <PlusIcon />
                </Button>
              )}
              <Button
                type="button"
                onClick={onToggleOpen}
                variant="ghost"
                size="icon-sm"
                className="cursor-pointer hover:bg-muted/60"
                aria-label={m.views_forum_sidebar_hide_sidebar()}
              >
                <SidebarSimpleIcon />
              </Button>
            </div>
          </>
        )}
        {!isOpen && (
          <Button
            type="button"
            onClick={onToggleOpen}
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer hover:bg-muted/60 mx-auto"
            aria-label={m.views_forum_sidebar_show_sidebar()}
          >
            <SidebarIcon />
          </Button>
        )}
      </div>

      {isOpen && (
        <div className="flex-1 overflow-auto flex flex-col gap-1 px-3 pb-3 pt-2">
          {rows.map((row) => {
            let label = row._id
            if (channelField) {
              label = textOf(
                row[channelField.slug] ?? m.views_forum_channel_unnamed(),
              )
            }
            const isActive = row._id === activeRowId
            const canAccess = canAccessRow(row)
            const canManage = canManageRow(row)
            const mentionCount = mentionCountByRowId[row._id] ?? 0
            // The edit/delete buttons are siblings of the channel button, not
            // children: a button inside a button breaks hydration.
            return (
              <div
                key={row._id}
                // The state comes from the channel button `aria-current`.
                className="group w-full flex items-center gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors has-[[aria-current=true]]:bg-muted has-[[aria-current=true]]:text-foreground not-has-[[aria-current=true]]:hover:bg-muted/60 not-has-[[aria-current=true]]:hover:text-foreground"
              >
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={isActive || undefined}
                  className="h-auto min-w-0 flex-1 cursor-pointer justify-start gap-2 border-0 p-0 text-left font-normal hover:bg-transparent"
                  onClick={() => onSelectRow(row._id)}
                >
                  {canAccess && <span className="font-medium">#</span>}
                  {!canAccess && <LockKeyIcon data-icon="inline-start" />}
                  <span className="truncate">{label}</span>
                  {mentionCount > 0 && (
                    <Badge
                      className="ml-auto"
                      aria-label={m.views_forum_sidebar_mentions({
                        mentionCount,
                      })}
                    >
                      <AtIcon data-icon="inline-start" />
                      {mentionCount > 99 && '99+'}
                      {mentionCount <= 99 && mentionCount}
                    </Badge>
                  )}
                </Button>
                {canManage && (
                  <span className="flex items-center gap-1 opacity-0 transition pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="cursor-pointer hover:bg-muted/60"
                      onClick={(event) => {
                        event.stopPropagation()
                        onEditRow(row)
                      }}
                      aria-label={m.views_forum_sidebar_edit_channel()}
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="cursor-pointer hover:bg-muted/60"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDeleteRow(row)
                      }}
                      aria-label={m.views_forum_sidebar_delete_channel()}
                    >
                      <TrashIcon />
                    </Button>
                  </span>
                )}
              </div>
            )
          })}
          {rows.length === 0 && (
            <DataTableEmpty
              icon={HashIcon}
              title={m.views_forum_sidebar_no_channel_created_use_add()}
              className="p-4 md:p-4"
            />
          )}
        </div>
      )}
    </aside>
  )
}
