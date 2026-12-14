import {
  ListIcon,
  LockIcon,
  PlusIcon,
  SquaresFourIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { LoadError } from '#/components/common/route-status'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  usePasswordChannelDeleteMutation,
  usePasswordEntryDeleteMutation,
} from '#/integrations/tanstack-query/mutations/extensions/apps'
import {
  passwordChannelsQueryOptions,
  passwordEntriesQueryOptions,
  passwordEntryQueryOptions,
} from '#/integrations/tanstack-query/queries/extensions/apps'
import { detached } from '#/lib/detached'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { readStoredText, storeKey, writeStoredText } from '#/lib/local-store'
import { refId } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'

import { ChannelDialog } from './channel-dialog'
import { ChannelSidebar } from './channel-sidebar'
import { EntryDialog } from './entry-dialog'
import type { PasswordsView } from './entry-list'
import { EntryList, isPasswordsView } from './entry-list'
import { invalidatePasswords } from './passwords-types'
import type {
  PasswordChannel,
  PasswordEntry,
  PasswordEntrySummary,
} from './passwords-types'

/** Confirmed deletion: notifies and closes the alert, or shows the API error. */
function deleteCallbacks(
  success: string,
  context: string,
  close: () => void,
): { onSuccess: () => void; onError: (error: unknown) => void } {
  return {
    onSuccess: (): void => {
      toast.success(success)
      close()
    },
    onError: (error): void => handleApiError(error, { context }),
  }
}

const VIEW_STORAGE_KEY = storeKey('passwords-view')

/** The view stored in the browser; unavailable storage or a stale value means table. */
function storedView(): PasswordsView {
  const stored = readStoredText(VIEW_STORAGE_KEY)
  if (isPasswordsView(stored)) return stored
  return 'table'
}

/** Nobody else writes the key while the screen is open: nothing to subscribe to. */
function subscribeNothing(): () => void {
  return (): void => undefined
}

// Stable empty value: `data ?? []` would create a new array per render while the
// list loads.
const NO_CHANNELS: ReadonlyArray<PasswordChannel> = []

export default function PasswordsModule(): React.JSX.Element {
  const currentUserId = useSession().user?._id ?? ''

  const channelsQuery = useQuery(passwordChannelsQueryOptions())
  const [pickedId, setActiveId] = React.useState<string | null>(null)

  // Main view = table (like the other applications); cards is the alternative.
  // Unavailable storage (private tab, full quota) only loses the preference. The
  // stored value comes in through `useSyncExternalStore`, with the table as the server
  // snapshot: hydration does not diverge
  // (react.dev/reference/react/useSyncExternalStore).
  const savedView = React.useSyncExternalStore(
    subscribeNothing,
    storedView,
    (): PasswordsView => 'table',
  )
  const [chosenView, setView] = React.useState<PasswordsView | null>(null)
  const view = chosenView ?? savedView
  function changeView(next: PasswordsView): void {
    setView(next)
    writeStoredText(VIEW_STORAGE_KEY, next)
  }

  // Dynamic-target dialogs (`null` = create). Opened through the handle: the dialog
  // remounts (`key={nonce}`) in the same commit, and a `ref.click()` would hit a
  // trigger still without a handler (see lib/dialog-handle).
  const channelEdit = useRequestedTarget<PasswordChannel | null, DialogHandle>(
    createDialogHandle,
  )
  const entryEdit = useRequestedTarget<PasswordEntry | null, DialogHandle>(
    createDialogHandle,
  )
  const channelDelete = useRequestedTarget<PasswordChannel, ConfirmHandle>(
    createConfirmHandle,
  )
  const entryDelete = useRequestedTarget<PasswordEntrySummary, ConfirmHandle>(
    createConfirmHandle,
  )
  const channelToDelete = channelDelete.target?.item
  const entryToDelete = entryDelete.target?.item

  const channels = channelsQuery.data ?? NO_CHANNELS

  // The valid selection comes from render: the chosen channel if it is still in the
  // list, otherwise the first one (react.dev/learn/you-might-not-need-an-effect).
  let activeId = channels[0]?._id ?? null
  if (pickedId && channels.some((c) => c._id === pickedId)) activeId = pickedId

  const activeChannel = channels.find((c) => c._id === activeId) ?? null
  const queryClient = useQueryClient()
  const entriesQuery = useQuery(passwordEntriesQueryOptions(activeId ?? ''))

  // The listing does not carry the secret: editing reads the whole entry
  // before opening the form, which needs the current password.
  async function requestEntryEdit(entry: PasswordEntrySummary): Promise<void> {
    try {
      const full = await queryClient.query(
        passwordEntryQueryOptions(entry.channel, entry._id),
      )
      entryEdit.request(full)
    } catch (error) {
      handleApiError(error, { context: m.queue_passwords_entry_read_error() })
    }
  }

  const deleteChannel = usePasswordChannelDeleteMutation({
    // Only the channel list (`exact`): the passwords live under its key, and
    // invalidating the prefix refetched the passwords GET of the just deleted channel
    // (404 PASSWORDS_CHANNEL_NOT_FOUND). The selection jumps to another channel through the
    // effect above and the deleted one's query leaves the cache (`gcTime: 0`).
    async onSuccess(
      _data,
      _variables,
      _onMutateResult,
      { client },
    ): Promise<void> {
      await invalidateResources(client, [['passwordChannels']])
    },
  })
  const deleteEntry = usePasswordEntryDeleteMutation({
    onSuccess: invalidatePasswords,
  })

  function computeCanEdit(): boolean {
    if (!activeChannel) return false
    if (refId(activeChannel.owner) === currentUserId) return true
    return activeChannel.members.some(
      (member) => refId(member) === currentUserId,
    )
  }
  const canEdit = computeCanEdit()

  function confirmDeleteChannel(close: () => void): void {
    if (!channelToDelete) return
    deleteChannel.mutate(
      { channelId: channelToDelete._id },
      deleteCallbacks(
        m.queue_passwords_channel_deleted(),
        m.queue_passwords_channel_delete_error(),
        close,
      ),
    )
  }

  function confirmDeleteEntry(close: () => void): void {
    if (!entryToDelete) return
    deleteEntry.mutate(
      { channelId: activeId ?? '', entryId: entryToDelete._id },
      deleteCallbacks(
        m.queue_passwords_entry_deleted(),
        m.queue_passwords_entry_delete_error(),
        close,
      ),
    )
  }

  return (
    <PageShell data-testid="module-passwords">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>{m.queue_passwords_passwords()}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-0">
        {channelsQuery.status === 'pending' && (
          <div className="flex h-full max-md:flex-col">
            <div className="w-72 border-r p-3 max-md:w-full max-md:border-r-0 max-md:border-b">
              <Skeleton className="h-8 w-full" />
            </div>
            <div className="flex-1 p-4">
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
        )}

        {channelsQuery.status === 'error' && (
          <LoadError
            message={channelsQuery.error.message}
            refetch={detached(() => channelsQuery.refetch())}
          />
        )}

        {channelsQuery.status === 'success' && (
          <div className="flex h-full min-h-0 max-md:flex-col">
            <ChannelSidebar
              channels={channels}
              activeChannelId={activeId}
              currentUserId={currentUserId}
              onSelect={(c) => setActiveId(c._id)}
              onCreate={() => channelEdit.request(null)}
              onEdit={channelEdit.request}
              onDelete={channelDelete.request}
            />

            <div className="flex min-w-0 flex-1 flex-col">
              {!activeChannel && (
                <Empty className="flex-1">
                  <EmptyHeader>
                    <EmptyDescription>
                      {m.queue_passwords_select_create_channel_get_started()}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}

              {activeChannel && (
                <React.Fragment>
                  <div className="flex items-center justify-between gap-2 border-b p-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {activeChannel.private && (
                          <LockIcon className="text-muted-foreground size-4" />
                        )}
                        <h2 className="truncate font-medium">
                          {activeChannel.name}
                        </h2>
                        <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                          <UsersIcon className="size-3" />
                          {activeChannel.members.length}
                        </span>
                      </div>
                      {activeChannel.description && (
                        <p className="text-muted-foreground truncate text-xs">
                          {activeChannel.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <ToggleGroup
                        aria-label={m.queue_passwords_view()}
                        variant="outline"
                        size="sm"
                        value={[view]}
                        onValueChange={(groupValue) => {
                          // Single selection, always with a value: unchecking the
                          // active item arrives as an empty list and is ignored.
                          const next = groupValue[0]
                          if (isPasswordsView(next)) changeView(next)
                        }}
                      >
                        <ToggleGroupItem
                          value="table"
                          title={m.queue_passwords_list_table()}
                          aria-label={m.queue_passwords_list_table()}
                        >
                          <ListIcon />
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="cards"
                          title={m.queue_passwords_cards()}
                          aria-label={m.queue_passwords_cards()}
                        >
                          <SquaresFourIcon />
                        </ToggleGroupItem>
                      </ToggleGroup>

                      {canEdit && (
                        <Button
                          size="sm"
                          onClick={() => entryEdit.request(null)}
                        >
                          <PlusIcon data-icon="inline-start" />
                          {m.queue_passwords_new_password()}
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 overflow-auto">
                    <EntryList
                      entries={entriesQuery.data ?? []}
                      isLoading={entriesQuery.isPending}
                      canEdit={canEdit}
                      view={view}
                      onEdit={detached(requestEntryEdit)}
                      onDelete={entryDelete.request}
                    />
                  </div>
                </React.Fragment>
              )}
            </div>
          </div>
        )}
      </PageShellContent>

      <ChannelDialog
        key={`channel-${channelEdit.target?.nonce ?? 0}`}
        handle={channelEdit.handle}
        channel={channelEdit.target?.item}
      />

      {activeChannel && (
        <EntryDialog
          key={`entry-${entryEdit.target?.nonce ?? 0}`}
          handle={entryEdit.handle}
          channelId={activeChannel._id}
          entry={entryEdit.target?.item}
        />
      )}

      <ConfirmDialog
        key={`channel-delete-${channelDelete.target?.nonce ?? 0}`}
        handle={channelDelete.handle}
        isPending={deleteChannel.isPending}
        onConfirm={(close) => confirmDeleteChannel(close)}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.queue_passwords_delete_channel({
              value: channelToDelete?.name ?? '',
            })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.queue_passwords_all_passwords_channel_deleted_action()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <ConfirmDialog
        key={`entry-delete-${entryDelete.target?.nonce ?? 0}`}
        handle={entryDelete.handle}
        isPending={deleteEntry.isPending}
        onConfirm={(close) => confirmDeleteEntry(close)}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.queue_passwords_delete_password({
              value: entryToDelete?.title ?? '',
            })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.queue_passwords_action_cannot_undone()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </PageShell>
  )
}
