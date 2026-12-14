import {
  DotsThreeVerticalIcon,
  GlobeIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import { ScrollArea } from '#/components/ui/scroll-area'
import { refId } from '#/lib/populated-ref'
import { onActivateKey } from '#/lib/popup-keys'
import { m } from '#/paraglide/messages.js'

import type { PasswordChannel } from './passwords-types'

type ChannelSidebarProps = {
  channels: ReadonlyArray<PasswordChannel>
  activeChannelId: string | null
  currentUserId: string
  onSelect: (channel: PasswordChannel) => void
  onCreate: () => void
  onEdit: (channel: PasswordChannel) => void
  onDelete: (channel: PasswordChannel) => void
}

export function ChannelSidebar({
  channels,
  activeChannelId,
  currentUserId,
  onSelect,
  onCreate,
  onEdit,
  onDelete,
}: ChannelSidebarProps): React.JSX.Element {
  return (
    <div className="flex w-72 shrink-0 flex-col border-r max-md:max-h-64 max-md:w-full max-md:border-r-0 max-md:border-b">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <span className="text-sm font-medium">
          {m.queue_channel_sidebar_channels()}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={onCreate}
        >
          <PlusIcon data-icon="inline-start" />
          {m.queue_channel_sidebar_new()}
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-0.5 p-2">
          {channels.length === 0 && (
            <Empty className="p-4">
              <EmptyHeader>
                <EmptyDescription>
                  {m.queue_channel_sidebar_no_channel_yet_create_first()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}

          {channels.map((channel) => {
            const isOwner = refId(channel.owner) === currentUserId
            const isActive = channel._id === activeChannelId
            // The channel also opens through the keyboard. It does not become `role="button"`
            // because the owner actions menu lives inside, and a button inside a
            // button is invalid HTML.
            return (
              <Item
                key={channel._id}
                size="sm"
                tabIndex={0}
                aria-current={isActive}
                className="cursor-pointer px-2 py-2 hover:bg-muted aria-[current=true]:bg-muted"
                onClick={() => onSelect(channel)}
                onKeyDown={onActivateKey(() => onSelect(channel))}
              >
                <ItemMedia
                  variant="icon"
                  className="text-muted-foreground"
                >
                  {channel.private && <LockIcon />}
                  {!channel.private && <GlobeIcon />}
                </ItemMedia>

                <ItemContent className="min-w-0 gap-0">
                  <ItemTitle className="w-full truncate">
                    {channel.name}
                  </ItemTitle>
                  {channel.description && (
                    <ItemDescription className="truncate text-xs">
                      {channel.description}
                    </ItemDescription>
                  )}
                </ItemContent>

                <ItemActions>
                  <Badge variant="secondary">{channel.entriesCount}</Badge>

                  {isOwner && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={m.queue_channel_sidebar_channel_actions()}
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="shrink-0 opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100"
                            onClick={(e) => e.stopPropagation()}
                          />
                        }
                      >
                        <DotsThreeVerticalIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenuGroup>
                          <DropdownMenuItem onClick={() => onEdit(channel)}>
                            <PencilIcon data-icon="inline-start" />
                            {m.common_edit()}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => onDelete(channel)}
                          >
                            <TrashIcon data-icon="inline-start" />
                            {m.common_delete()}
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </ItemActions>
              </Item>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}
