import { FilePdfIcon, ImageIcon, WarningIcon } from '@phosphor-icons/react'
import React from 'react'

import { RichText } from '#/components/common/rich-text'
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '#/components/ui/attachment'
import { Bubble, BubbleContent } from '#/components/ui/bubble'
import { Marker, MarkerContent, MarkerIcon } from '#/components/ui/marker'
import { Message, MessageContent } from '#/components/ui/message'
import type { ChatMessage as ChatMessageData } from '#/hooks/use-chat-socket'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

type ChatMessageProps = {
  readonly message: ChatMessageData
}

export function ChatMessage({ message }: ChatMessageProps): React.JSX.Element {
  const isUser = message.role === 'user'
  const isSystemWarning = message.variant === 'system-warning'

  if (isSystemWarning) {
    return (
      <Marker
        data-testid="chat-message-system-warning"
        role="alert"
        className="justify-center text-destructive"
      >
        <MarkerIcon>
          <WarningIcon />
        </MarkerIcon>
        <MarkerContent>
          <strong className="font-medium">
            {m.chat_message_system_notice()}
          </strong>{' '}
          {message.content}
        </MarkerContent>
      </Marker>
    )
  }

  let align: 'start' | 'end' = 'start'
  let bubbleVariant: 'default' | 'muted' = 'muted'
  if (isUser) {
    align = 'end'
    bubbleVariant = 'default'
  }

  return (
    <Message
      data-testid="chat-message"
      align={align}
    >
      <MessageContent>
        {message.file && (
          <Attachment size="xs">
            <AttachmentMedia>
              {message.file.type === 'image' && <ImageIcon />}
              {message.file.type !== 'image' && <FilePdfIcon />}
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{message.file.filename}</AttachmentTitle>
              <AttachmentDescription>
                {message.file.type === 'image' && m.chat_message_image()}
                {message.file.type !== 'image' && 'PDF'}
              </AttachmentDescription>
            </AttachmentContent>
          </Attachment>
        )}
        <Bubble
          variant={bubbleVariant}
          className="max-w-17/20"
        >
          <BubbleContent>
            {message.content && (
              <RichText
                content={message.content}
                // The reply is model output that may quote rows anyone wrote:
                // no image from another host loads on its own.
                images="same-origin"
                className={cn(
                  '[&_pre]:overflow-x-auto [&_pre]:max-w-full [&_pre]:whitespace-pre-wrap',
                  '[&_code]:break-all',
                  '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
                  isUser && 'prose-invert',
                  // In dark mode primary is light and the text on it is dark;
                  // `prose-invert` would give light text on a light background.
                  isUser &&
                    'dark:[--tw-prose-invert-body:var(--primary-foreground)] dark:[--tw-prose-invert-bold:var(--primary-foreground)] dark:[--tw-prose-invert-links:var(--primary-foreground)] dark:[--tw-prose-invert-code:var(--primary-foreground)] dark:[--tw-prose-invert-headings:var(--primary-foreground)]',
                )}
              />
            )}
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  )
}
