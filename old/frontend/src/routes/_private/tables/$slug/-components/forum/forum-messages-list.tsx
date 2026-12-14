import {
  ArrowBendUpLeftIcon,
  ChatCircleIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { RichText, RichTextContent } from '#/components/common/rich-text'
import { DataTableEmpty } from '#/components/common/table'
import { AttachmentGroup } from '#/components/ui/attachment'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Bubble, BubbleContent } from '#/components/ui/bubble'
import { Button } from '#/components/ui/button'
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from '#/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
} from '#/components/ui/message-scroller'
import { Toggle } from '#/components/ui/toggle'
import { canObserveIntersection } from '#/lib/browser-support'
import { targetHTMLElement } from '#/lib/dom-target'
import { populatedRef, refId, refInitials, refLabel } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'

import { ForumFileAttachment } from './forum-documents'
import type { ForumMessage } from './forum-types'

// The two message reactions; the label is what the screen reader announces.
const REACTIONS = [
  {
    emoji: '👍',
    get label(): string {
      return m.views_forum_reaction_like()
    },
  },
  {
    emoji: '❤️',
    get label(): string {
      return m.views_forum_reaction_love()
    },
  },
] as const

type ForumMessagesListProps = {
  readonly messages: ReadonlyArray<ForumMessage>
  readonly currentUserId: string
  readonly onReply: (messageId: string) => void
  readonly onEdit: (index: number) => void
  readonly onDelete: (index: number) => void
  readonly onToggleReaction: (index: number, emoji: string) => void
  readonly trackedMentionMessageIds?: ReadonlyArray<string>
  readonly onMentionMessageVisible?: (messageId: string) => void
  readonly scrollToMessageId?: string | null
  readonly scrollToMessageTick?: number
  readonly highlightedMessageId?: string | null
  readonly highlightedMessageTick?: number
  /** Floating shortcut (the "Mencionado"), anchored to the list corner. */
  readonly mentionJump?: React.ReactNode
}

/**
 * Following the last message, opening the channel at the end and the "go to the end" belong to
 * `MessageScroller`; whoever mounts the list passes a `key` per channel so each one
 * opens at the end.
 */
export function ForumMessagesList(
  props: ForumMessagesListProps,
): React.JSX.Element {
  return (
    <MessageScrollerProvider autoScroll>
      <ForumMessagesThread {...props} />
    </MessageScrollerProvider>
  )
}

function ForumMessagesThread({
  messages,
  currentUserId,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  trackedMentionMessageIds = [],
  onMentionMessageVisible,
  scrollToMessageId,
  scrollToMessageTick,
  highlightedMessageId,
  highlightedMessageTick,
  mentionJump,
}: ForumMessagesListProps): React.JSX.Element {
  const { scrollToMessage } = useMessageScroller()
  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  // The highlight applies to the current request (id + tick) until the timer expires it: what
  // lights up comes from the render, and the effect only schedules the clearing
  // (react.dev/learn/you-might-not-need-an-effect).
  const [expiredFlash, setExpiredFlash] = React.useState<{
    readonly id: string
    readonly tick: number | undefined
  } | null>(null)
  let flashMessageId: string | null = null
  if (
    highlightedMessageId &&
    !(
      expiredFlash?.id === highlightedMessageId &&
      expiredFlash.tick === highlightedMessageTick
    )
  ) {
    flashMessageId = highlightedMessageId
  }

  React.useEffect(() => {
    if (!scrollToMessageId) return
    scrollToMessage(scrollToMessageId, { align: 'center', behavior: 'smooth' })
  }, [scrollToMessage, scrollToMessageId, scrollToMessageTick])

  React.useEffect((): void | (() => void) => {
    if (!highlightedMessageId) return
    const timeout = window.setTimeout(() => {
      setExpiredFlash({
        id: highlightedMessageId,
        tick: highlightedMessageTick,
      })
    }, 3500)
    return (): void => window.clearTimeout(timeout)
  }, [highlightedMessageId, highlightedMessageTick])

  // Own observer, not `useMessageScrollerVisibility`: the mention only
  // counts as seen with 60% of it on screen, and the hook marks it at the first pixel.
  React.useEffect(() => {
    if (!onMentionMessageVisible) return
    if (trackedMentionMessageIds.length === 0) return
    const root = viewportRef.current
    if (!root || !canObserveIntersection()) return

    const trackedSet = new Set(trackedMentionMessageIds)
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const messageId = targetHTMLElement(entry.target)?.dataset.messageId
          if (!messageId || !trackedSet.has(messageId)) continue
          onMentionMessageVisible(messageId)
        }
      },
      {
        root,
        threshold: 0.6,
      },
    )

    // `MessageScrollerItem` already marks each row with `data-message-id`.
    for (const node of root.querySelectorAll<HTMLElement>(
      '[data-message-id]',
    )) {
      if (trackedSet.has(node.dataset.messageId ?? '')) observer.observe(node)
    }

    return (): void => observer.disconnect()
  }, [onMentionMessageVisible, trackedMentionMessageIds, messages.length])

  return (
    <MessageScroller
      data-testid="forum-messages-list"
      className="h-auto flex-1"
    >
      <MessageScrollerViewport
        ref={viewportRef}
        aria-label={m.views_forum_messages_list_channel_messages()}
      >
        <MessageScrollerContent className="gap-4 px-4 py-3">
          {messages.map((message, index) => {
            // Without a name, the e-mail before the generic one.
            let authorFallback: string = m.common_user()
            const populatedAuthor = populatedRef(message.author)
            if (populatedAuthor?.email) authorFallback = populatedAuthor.email
            const authorName = refLabel(message.author, authorFallback)
            const isOwn = message.authorId === currentUserId
            // All on the left, as it always was: aligning one's own to the right
            // turned it into a chat layout and changed the list design.
            const align = 'start'
            let replyMessage: ForumMessage | null = null
            if (message.replyTo) {
              replyMessage =
                messages.find((item) => item.id === message.replyTo) ?? null
            }
            let bubbleVariant: 'tinted' | 'muted' = 'muted'
            if (isOwn) bubbleVariant = 'tinted'
            let replySnippet = ''
            if (replyMessage) {
              replySnippet =
                RichTextContent.toPlainText(replyMessage.text) ||
                m.views_forum_message_no_text()
            }

            return (
              <MessageScrollerItem
                key={message.id}
                messageId={message.id}
                scrollAnchor={isOwn}
                data-mention={
                  trackedMentionMessageIds.includes(message.id) || undefined
                }
                data-flash={flashMessageId === message.id || undefined}
                className="rounded-md transition data-mention:-m-2 data-mention:bg-primary/5 data-mention:p-2 data-mention:ring-1 data-mention:ring-primary/40 data-flash:animate-pulse data-flash:bg-warning/10 data-flash:ring-2 data-flash:ring-warning"
              >
                <Message align={align}>
                  <MessageAvatar>
                    <Avatar>
                      <AvatarFallback className="text-xs">
                        {refInitials(message.author ?? '')}
                      </AvatarFallback>
                    </Avatar>
                  </MessageAvatar>
                  <MessageContent className="gap-1.5">
                    <MessageHeader className="gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {authorName}
                      </span>
                      <span>{message.dateLabel}</span>
                      {isOwn && (
                        <span className="flex items-center gap-1">
                          <Button
                            aria-label={m.views_forum_messages_list_edit_message()}
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => onEdit(index)}
                            className="cursor-pointer"
                          >
                            <PencilIcon />
                          </Button>
                          <Button
                            aria-label={m.views_forum_messages_list_delete_message()}
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => onDelete(index)}
                            className="cursor-pointer"
                          >
                            <TrashIcon />
                          </Button>
                        </span>
                      )}
                    </MessageHeader>

                    {replyMessage && (
                      <div
                        data-slot="forum-message-reply"
                        className="max-w-4/5 rounded-md border bg-muted/40 px-2 py-1 text-xs"
                      >
                        <div className="font-medium text-muted-foreground">
                          {m.views_forum_messages_list_replying()}{' '}
                          {refLabel(replyMessage.author, m.common_user())}
                        </div>
                        <div className="line-clamp-2">{replySnippet}</div>
                      </div>
                    )}

                    {message.text && (
                      <Bubble variant={bubbleVariant}>
                        <BubbleContent>
                          <RichText content={message.text} />
                        </BubbleContent>
                      </Bubble>
                    )}

                    {message.attachments.length > 0 && (
                      <AttachmentGroup className="max-w-full">
                        {message.attachments.map((file) => (
                          <ForumFileAttachment
                            key={file._id}
                            file={file}
                            size="sm"
                            titleClassName="max-w-40"
                          />
                        ))}
                      </AttachmentGroup>
                    )}

                    <ForumMessageMentions message={message} />

                    <MessageFooter className="gap-2 px-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => onReply(message.id)}
                        className="cursor-pointer"
                      >
                        <ArrowBendUpLeftIcon data-icon="inline-start" />
                        {m.views_forum_messages_list_reply()}
                      </Button>
                      {REACTIONS.map(({ emoji, label }) => {
                        const users =
                          message.reactions.find((r) => r.emoji === emoji)
                            ?.users ?? []
                        return (
                          <Toggle
                            key={emoji}
                            size="sm"
                            aria-label={`${label} (${users.length})`}
                            pressed={users.includes(currentUserId)}
                            onPressedChange={() =>
                              onToggleReaction(index, emoji)
                            }
                            className="cursor-pointer px-2.5 data-pressed:bg-primary/10 data-pressed:text-primary hover:data-pressed:bg-primary/15"
                          >
                            {emoji} {users.length}
                          </Toggle>
                        )
                      })}
                    </MessageFooter>
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            )
          })}
          {messages.length === 0 && (
            <MessageScrollerItem>
              <DataTableEmpty
                icon={ChatCircleIcon}
                title={m.views_forum_messages_list_no_messages_yet()}
                description={m.views_forum_messages_list_write_first_message_channel()}
              />
            </MessageScrollerItem>
          )}
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton />
      {mentionJump && (
        <div className="absolute right-4 bottom-4">{mentionJump}</div>
      )}
    </MessageScroller>
  )
}

/**
 * A mention made in the editor already shows in the text; the chip only repeated the name. It stays
 * only for a mention that is not there.
 */
function ForumMessageMentions({
  message,
}: {
  readonly message: ForumMessage
}): React.JSX.Element | null {
  const outsideText = message.mentions
    .map((mention) => {
      const user = populatedRef(mention)
      if (!user) return { id: refId(mention), label: refId(mention) }
      return { id: user._id, label: user.name || user.email }
    })
    .filter(
      ({ id, label }) =>
        !message.text.includes(id) && !message.text.includes(`@${label}`),
    )
  if (outsideText.length === 0) return null
  return (
    <div
      data-slot="forum-message-mentions"
      className="flex flex-wrap gap-1"
    >
      {outsideText.map(({ id, label }) => (
        <Badge
          key={`${message.id}-mention-${id}`}
          variant="secondary"
          className="text-meta"
        >
          @{label}
        </Badge>
      ))}
    </div>
  )
}
