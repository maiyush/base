import { ArrowDownIcon, AtIcon } from '@phosphor-icons/react'
import {
  isCancelledError,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import React from 'react'
import { toast } from 'sonner'

import { createConfirmHandle } from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { useIsMobile } from '#/hooks/use-mobile'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useForumMentionReadMutation } from '#/integrations/tanstack-query/mutations/row'
import {
  forumUnreadMentionsQueryOptions,
  rowQueryOptions,
} from '#/integrations/tanstack-query/queries/row'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { replaceById } from '#/lib/by-id'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { withActiveChannel } from '#/lib/forum-helpers'
import { rawText } from '#/lib/list-search'
import {
  parseStoredIdLists,
  readStoredText,
  storeKey,
  writeStoredJson,
  writeStoredText,
} from '#/lib/local-store'
import { isRecord } from '#/lib/payload-guard'
import { readRows, readText } from '#/lib/row-read'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

import {
  ForumChannelDialog,
  ForumHeader,
  ForumMessagesList,
  ForumSidebar,
  forumChannelDefaultValues,
} from '../forum'
import { TableForumViewComposer } from './table-forum-view-composer'
import { TableForumViewDeleteDialogs } from './table-forum-view-delete-dialogs'
import { TableForumViewDocuments } from './table-forum-view-documents'
import { useForumChannelActions } from './use-forum-channel-actions'
import { useForumComposerState } from './use-forum-composer-state'
import { useForumMessageActions } from './use-forum-message-actions'
import type { StatefulTableViewProps } from './view-props'
import { useForumSync } from '../../-use-forum-sync'
import { useRowListCache } from '../../-use-row-list-cache'
import {
  canAddForumChannel,
  createForumChannelAccess,
  resolveForumChannelFields,
} from '../forum/forum-channels'
import {
  collectActiveChannelMentionAlerts,
  collectForumDocuments,
  collectMentionAlerts,
  collectUnseenMentionIds,
  countMentionsByRowId,
  mentionAlertsSignature,
  pruneSeenMentions,
  readForumMessages,
  resolveForumMessageFields,
} from '../forum/forum-messages'
import type { SeenMentions } from '../forum/forum-messages'

const FORUM_COMPOSER_LAYOUT_KEY = storeKey('forum-composer')

const readSeenMentions = createIsomorphicFn()
  .client((key: string): SeenMentions => {
    // `readStoredText` does not throw with blocked storage (private tab).
    return parseStoredIdLists(readStoredText(key))
  })
  .server((): SeenMentions => ({}))

/** The composer position the user picked; on SSR, below. */
const readComposerLayout = createIsomorphicFn()
  .client((): 'side' | 'bottom' => {
    // `readStoredText` does not throw with the storage blocked (private tab,
    // browser policy); the raw `getItem` brought down the forum screen.
    const stored = readStoredText(FORUM_COMPOSER_LAYOUT_KEY)
    if (stored === 'side') return 'side'
    return 'bottom'
  })
  .server((): 'side' | 'bottom' => 'bottom')

export function TableForumView({
  data,
  headers,
  tableSlug,
  table,
  listParams,
}: StatefulTableViewProps): React.JSX.Element {
  const queryClient = useQueryClient()

  // Only the mutation `mutateAsync` (stable): the whole object changes on
  // every render and would recreate the callbacks that use it.
  const { mutateAsync: markMentionRead } = useForumMentionReadMutation()

  const auth = useSession().user
  const { data: profile } = useQuery(profileQueryOptions())
  const currentUserId = auth?._id ?? profile?._id ?? ''
  const mentionsStorageKey = storeKey(
    'forum-mentions',
    `${tableSlug}:${currentUserId || 'anonymous'}`,
  )

  const rowList = useRowListCache(tableSlug, listParams)
  const [activeRowId, setActiveRowId] = React.useState<string | null>(
    data[0]?._id ?? null,
  )
  // A just-created channel: the list cache already has it, but the `data` prop only arrives
  // on the next Query notification, and the render in between sent the active
  // channel back to the first of the list. Until it arrives, the choice stays.
  const [createdRowId, setCreatedRowId] = React.useState<string | null>(null)

  const activeChannelData = useForumSync(tableSlug, listParams, activeRowId)
  const rows = withActiveChannel(data, activeChannelData)

  // The write response is the whole record: it applies to the list and to the
  // channel detail, which the polling reads.
  const replaceRow = async (next: WorkspaceRowShowResponse): Promise<void> => {
    queryClient.setQueryData(
      rowQueryOptions(tableSlug, next._id).queryKey,
      next,
    )
    await rowList.setRows((prev) => replaceById(prev, next))
  }
  const [activeTab, setActiveTab] = React.useState('chat')
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true)
  const [composerLayout, setComposerLayout] = React.useState<'side' | 'bottom'>(
    readComposerLayout,
  )
  const isMobile = useIsMobile()
  // On mobile the 360px side panel does not fit; forces the composer below,
  // keeping the saved preference for desktop.
  let effectiveComposerLayout = composerLayout
  if (isMobile) effectiveComposerLayout = 'bottom'
  // On mobile the channels list starts collapsed (frees the chat); it only does not force
  // if the user already toggled manually.
  const [sidebarUserToggled, setSidebarUserToggled] = React.useState(false)
  const [seenMobile, setSeenMobile] = React.useState(false)
  if (seenMobile !== isMobile) {
    setSeenMobile(isMobile)
    if (isMobile && !sidebarUserToggled) setIsSidebarOpen(false)
  }

  const composer = useForumComposerState(activeRowId)
  const deleteMessageRequest = useRequestedTarget<number, ConfirmHandle>(
    createConfirmHandle,
  )
  const [seenMentionIdsByChannel, setSeenMentionIdsByChannel] =
    React.useState<SeenMentions>(() => readSeenMentions(mentionsStorageKey))
  // Switching table or account switches the key. The state reloads **during
  // render**, before any effect: with the read in an effect, the write
  // effect ran first, with the previous key state and the new key, and
  // one table "seen" overwrote the other one.
  const [seenMentionsKey, setSeenMentionsKey] =
    React.useState(mentionsStorageKey)
  if (seenMentionsKey !== mentionsStorageKey) {
    setSeenMentionsKey(mentionsStorageKey)
    setSeenMentionIdsByChannel(readSeenMentions(mentionsStorageKey))
  }
  const [mentionJumpTick, setMentionJumpTick] = React.useState(0)
  const [mentionJumpMessageId, setMentionJumpMessageId] = React.useState<
    string | null
  >(null)
  const [highlightMentionMessageId, setHighlightMentionMessageId] =
    React.useState<string | null>(null)
  const [highlightMentionTick, setHighlightMentionTick] = React.useState(0)
  // Scrolls to the message and highlights it: the notification link and the "Mencionado".
  const jumpToMessage = (messageId: string): void => {
    setMentionJumpMessageId(messageId)
    setMentionJumpTick((value) => value + 1)
    setHighlightMentionMessageId(messageId)
    setHighlightMentionTick((value) => value + 1)
  }

  // Deep link through query params (?channelId=...&messageId=...), used by the
  // forum mention notifications to open the right channel and scroll to the
  // specific message.
  // The new URL picks the channel and the message during render, with no effect
  // ("adjust state when a prop changes", react.dev/learn/you-might-not-need-an-effect).
  const searchParams = useRouterState({ select: (s) => s.location.search })
  const [seenSearchParams, setSeenSearchParams] = React.useState<unknown>(null)
  if (seenSearchParams !== searchParams) {
    setSeenSearchParams(searchParams)
    if (isRecord(searchParams)) {
      const channelId = rawText(searchParams.channelId)
      const messageId = rawText(searchParams.messageId)
      if (channelId) setActiveRowId(channelId)
      if (messageId) jumpToMessage(messageId)
    }
  }

  React.useEffect(() => {
    writeStoredText(FORUM_COMPOSER_LAYOUT_KEY, composerLayout)
  }, [composerLayout])

  React.useEffect(() => {
    writeStoredJson(mentionsStorageKey, seenMentionIdsByChannel)
  }, [mentionsStorageKey, seenMentionIdsByChannel])

  const channelFields = resolveForumChannelFields(headers)
  const channelField = channelFields.channel
  const channelPrivacyField = channelFields.privacy
  const channelMembersField = channelFields.members
  const messagesField = channelFields.messages

  const activeRow = rows.find((row) => row._id === activeRowId) ?? null

  const { canAccessChannel, canManageChannel } = createForumChannelAccess(
    channelFields,
    currentUserId,
  )
  const canAddChannel = canAddForumChannel(table, currentUserId)

  // The open channel is always one the person can access: the chosen one, if still
  // valid, or the first accessible one of the list.
  const selectedRow = rows.find((row) => row._id === activeRowId)
  let resolvedActiveRowId =
    rows.find((row) => canAccessChannel(row))?._id ?? null
  if (selectedRow && canAccessChannel(selectedRow)) {
    resolvedActiveRowId = selectedRow._id
  }
  const awaitingCreated = !selectedRow && activeRowId === createdRowId
  if (selectedRow && createdRowId === selectedRow._id) setCreatedRowId(null)
  if (!awaitingCreated && resolvedActiveRowId !== activeRowId) {
    setActiveRowId(resolvedActiveRowId)
  }

  function computeMessagesGroup():
    WorkspaceTableGroupResponse | null | undefined {
    if (!messagesField?.group?.slug) return null
    return table.groups.find(
      (group) => group.slug === messagesField.group?.slug,
    )
  }
  const messageFields = resolveForumMessageFields(computeMessagesGroup())

  // RAW sub-rows, not `toGroupItems`: the author and the attachments only reach
  // the screen with the refs populated, and the flattening into ids is on the submit side.
  function computeRawMessages(): Array<WorkspaceRowShowResponse> {
    if (!activeRow || !messagesField) return []
    return readRows(activeRow[messagesField.slug])
  }
  const rawMessages = computeRawMessages()

  const messages = readForumMessages(rawMessages, messageFields)
  const documents = collectForumDocuments(messages)

  const mentionAlertsByChannel = collectMentionAlerts(
    rows,
    messagesField,
    messageFields,
    currentUserId,
  )

  // The "seen" only keeps mentions still pending. Compared by content: the
  // `Map` is new on every render, and comparing it looped the render.
  const mentionAlertsKey = mentionAlertsSignature(mentionAlertsByChannel)
  const [prunedFor, setPrunedFor] = React.useState<string | null>(null)
  if (prunedFor !== mentionAlertsKey) {
    setPrunedFor(mentionAlertsKey)
    setSeenMentionIdsByChannel((prev) =>
      pruneSeenMentions(prev, mentionAlertsByChannel),
    )
  }

  const clearMentionAlert = (channelId: string, messageId: string): void => {
    setSeenMentionIdsByChannel((prev): SeenMentions => {
      const current = prev[channelId] ?? []
      if (current.includes(messageId)) return prev
      return { ...prev, [channelId]: [...current, messageId] }
    })

    void (async (): Promise<void> => {
      try {
        const updatedRow = await markMentionRead({
          slug: tableSlug,
          rowId: channelId,
          messageId,
        })
        void invalidateResources(queryClient, [['forumMentions', tableSlug]])
        await replaceRow(updatedRow)
      } catch {
        // The local "seen" stays even if the server does not save it.
      }
    })()
  }

  const channelActions = useForumChannelActions({
    tableSlug,
    rows,
    channelFields,
    canManageChannel,
    rowList,
    replaceRow,
    setActiveRowId,
    setCreatedRowId,
  })
  const { deleteChannel, resolveChannelLabel } = channelActions

  /**
   * Refetches the channel now, without waiting for the next cycle: it is what runs right after
   * sending. `refetchQueries` cancels the poll in flight (its response may
   * be from before the POST). Switching channels also cancels; that rejection is not
   * a failure.
   */
  const refreshRowById = async (rowId: string): Promise<void> => {
    if (!rowId) return
    try {
      await queryClient.refetchQueries(
        {
          queryKey: rowQueryOptions(tableSlug, rowId).queryKey,
          exact: true,
        },
        { throwOnError: true },
      )
    } catch (error) {
      if (!isCancelledError(error)) throw error
    }
  }

  const handleSelectRow = (rowId: string): void => {
    const row = rows.find((item) => item._id === rowId)
    if (!row) return
    if (!canAccessChannel(row)) {
      toast.warning(m.views_table_forum_view_private_channel(), {
        description:
          m.views_table_forum_view_only_members_channel_access_messages(),
      })
      return
    }
    setActiveRowId(rowId)
    void refreshRowById(rowId)
  }

  const { handleSend, handleDelete, toggleReaction } = useForumMessageActions({
    tableSlug,
    activeRow,
    messagesField,
    messageFields,
    messages,
    currentUserId,
    canAccessChannel,
    updateRow: channelActions.updateRow,
    composer,
    refreshRowById,
  })

  const [jumpRowId, setJumpRowId] = React.useState(activeRowId)
  if (jumpRowId !== activeRowId) {
    setJumpRowId(activeRowId)
    setMentionJumpMessageId(null)
    setHighlightMentionMessageId(null)
  }

  const unseenMentionIdsByChannel = collectUnseenMentionIds(
    mentionAlertsByChannel,
    seenMentionIdsByChannel,
  )

  const unreadMentions = useQuery({
    ...forumUnreadMentionsQueryOptions(tableSlug),
    enabled: Boolean(tableSlug && currentUserId),
  })

  const mentionCountByRowId = countMentionsByRowId({
    rows,
    messagesField,
    unseenMentionIdsByChannel,
    serverCounts: unreadMentions.data?.channels ?? {},
  })

  const activeChannelMentionAlerts = collectActiveChannelMentionAlerts({
    activeRowId,
    unseenMentionIdsByChannel,
    alertsByChannel: mentionAlertsByChannel,
  })

  const activeChannelPrimaryMentionAlert = activeChannelMentionAlerts[0] ?? null

  const handleMentionMessageVisible = (messageId: string): void => {
    if (!activeRowId) return
    clearMentionAlert(activeRowId, messageId)
    if (mentionJumpMessageId === messageId) {
      setMentionJumpMessageId(null)
    }
    if (highlightMentionMessageId === messageId) {
      setHighlightMentionMessageId(null)
    }
  }

  // The alert title names the channel, not "este canal": the destructive
  // confirmation must say what will vanish.
  const deleteChannelRow = rows.find(
    (row) => row._id === deleteChannel.target?.item,
  )
  let deleteChannelTitle: string = m.views_forum_this_channel()
  if (deleteChannelRow) {
    deleteChannelTitle =
      resolveChannelLabel(deleteChannelRow) || m.views_forum_this_channel()
  }

  let channelTitle: string = m.views_forum_channel()
  if (activeRow && channelField) {
    channelTitle = textOf(
      activeRow[channelField.slug] ?? m.views_forum_channel(),
    )
  }
  const channelDescription = readText(activeRow?.['descricao']) ?? ''
  const replyMessage =
    messages.find(
      (message) => composer.replyToId && message.id === composer.replyToId,
    ) ?? null

  return (
    <div
      className="flex h-full min-h-0 overflow-hidden"
      data-testid="table-forum-view"
    >
      <ForumSidebar
        rows={rows}
        activeRowId={activeRowId}
        channelField={channelField}
        canAddChannel={canAddChannel}
        isOpen={isSidebarOpen}
        onToggleOpen={() => {
          setSidebarUserToggled(true)
          setIsSidebarOpen((value) => !value)
        }}
        onAddChannel={() => channelActions.addChannelHandle.open(null)}
        onSelectRow={handleSelectRow}
        canAccessRow={canAccessChannel}
        canManageRow={canManageChannel}
        onEditRow={channelActions.handleChannelEdit}
        onDeleteRow={(row) => deleteChannel.request(row._id)}
        mentionCountByRowId={mentionCountByRowId}
      />

      <ForumChannelDialog
        mode="create"
        handle={channelActions.addChannelHandle}
        defaultValues={forumChannelDefaultValues}
        onValid={channelActions.onValidAddChannel}
        isPending={channelActions.createRow.status === 'pending'}
        requiresMembers={Boolean(channelMembersField)}
        requiresPrivacy={Boolean(channelPrivacyField)}
      />

      {/* No `key` per channel: the handleChannelEdit `open` opens the mounted
          instance, and the new key remounted it closed in the same batch -- the first
          edit (or of another channel) did not open (VIEW-FORUM-01). The form only mounts
          on open, already with the clicked channel defaults. */}
      <ForumChannelDialog
        mode="edit"
        handle={channelActions.editChannelHandle}
        defaultValues={channelActions.editChannelDefaults}
        onValid={channelActions.onValidEditChannel}
        isPending={channelActions.updateRow.status === 'pending'}
        requiresMembers={Boolean(channelMembersField)}
        requiresPrivacy={Boolean(channelPrivacyField)}
      />

      <TableForumViewDeleteDialogs
        deleteChannel={deleteChannel}
        deleteChannelTitle={deleteChannelTitle}
        onDeleteChannel={(id, close) => {
          void channelActions.handleChannelDelete(id, close)
        }}
        deleteMessageRequest={deleteMessageRequest}
        onDeleteMessage={(index, close) => {
          void handleDelete(index, close)
        }}
      />

      <section className="flex-1 flex flex-col min-h-0 min-w-0">
        <ForumHeader
          title={channelTitle}
          description={channelDescription}
          composerLayout={effectiveComposerLayout}
          onChangeLayout={setComposerLayout}
        />

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="flex-1 flex flex-col min-h-0"
        >
          {activeRow && (
            <TabsList className="shrink-0 mx-3 mt-3">
              <TabsTrigger
                value="chat"
                className="cursor-pointer"
              >
                {m.views_table_forum_view_messages()}
              </TabsTrigger>
              <TabsTrigger
                value="docs"
                className="cursor-pointer"
              >
                {m.views_table_forum_view_documents()}
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent
            value="chat"
            className="flex-1 flex flex-col min-h-0"
          >
            {activeRow && (
              <div
                className={cn(
                  'flex-1 min-h-0 relative',
                  effectiveComposerLayout === 'side' && 'flex',
                  effectiveComposerLayout !== 'side' && 'flex flex-col',
                )}
              >
                <ForumMessagesList
                  // One scroller per channel: each channel opens on the last message.
                  key={activeRowId}
                  messages={messages}
                  currentUserId={currentUserId}
                  onReply={composer.startReply}
                  onEdit={(index) => composer.startEdit(index, messages)}
                  onDelete={deleteMessageRequest.request}
                  onToggleReaction={detached(toggleReaction)}
                  trackedMentionMessageIds={
                    unseenMentionIdsByChannel[activeRowId ?? '']
                  }
                  onMentionMessageVisible={handleMentionMessageVisible}
                  scrollToMessageId={mentionJumpMessageId}
                  scrollToMessageTick={mentionJumpTick}
                  highlightedMessageId={highlightMentionMessageId}
                  highlightedMessageTick={highlightMentionTick}
                  mentionJump={
                    activeTab === 'chat' &&
                    activeChannelPrimaryMentionAlert && (
                      <Button
                        type="button"
                        size="sm"
                        className="cursor-pointer shadow-lg"
                        onClick={() =>
                          jumpToMessage(
                            activeChannelPrimaryMentionAlert.messageId,
                          )
                        }
                      >
                        <AtIcon data-icon="inline-start" />
                        <span>
                          {m.views_table_forum_view_mentioned()}
                          {activeChannelPrimaryMentionAlert.dateLabel &&
                            ` • ${activeChannelPrimaryMentionAlert.dateLabel}`}
                        </span>
                        <ArrowDownIcon data-icon="inline-end" />
                      </Button>
                    )
                  }
                />

                <TableForumViewComposer
                  composer={composer}
                  layout={effectiveComposerLayout}
                  replyMessage={replyMessage}
                  onSend={handleSend}
                />
              </div>
            )}
            {!activeRow && (
              <Empty>
                <EmptyHeader>
                  <EmptyDescription>
                    {m.views_table_forum_view_select_channel_see_messages()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </TabsContent>

          <TabsContent
            value="docs"
            className="min-h-0 flex-1"
          >
            <TableForumViewDocuments
              hasActiveChannel={Boolean(activeRow)}
              documents={documents}
            />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  )
}
