import {
  CheckCircleIcon,
  PaperPlaneTiltIcon,
  PaperclipIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
} from '@phosphor-icons/react'
import { getRouteApi } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '#/components/ui/attachment'
import { Bubble, BubbleContent } from '#/components/ui/bubble'
import { Button } from '#/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '#/components/ui/input-group'
import { Marker, MarkerContent, MarkerIcon } from '#/components/ui/marker'
import { Message, MessageContent } from '#/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '#/components/ui/message-scroller'
import { SheetClose } from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { useChatSocket } from '#/hooks/use-chat-socket'
import type { ToolActivity } from '#/hooks/use-chat-socket'
import { useChatUploadMutation } from '#/integrations/tanstack-query/mutations/chat'
import { settle } from '#/lib/detached'
import { formDataFile } from '#/lib/dom-target'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import { ChatMessage } from './chat-message'
import { ChatToolProposals } from './chat-tool-proposal'

const rootApi = getRouteApi('__root__')

type ChatPanelProps = {
  readonly onClose?: () => void
  /**
   * Mobile variant, inside the Sheet: the header "Fechar chat" is the
   * `SheetClose` itself. Before it got the `useDismissableDialog`
   * `closeRef` and called `close()`, which clicks the `closeRef` -- that
   * is, it clicked itself, and the Sheet did not close (TBL-05h).
   */
  readonly sheetClose?: boolean
}

export function ChatPanel({
  onClose,
  sheetClose = false,
}: ChatPanelProps): React.JSX.Element {
  const uploadFile = useChatUploadMutation()

  const { baseUrl, chatHistoryEnabled } = rootApi.useLoaderData()
  const [input, setInput] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const {
    messages,
    toolActivities,
    proposals,
    decideProposal,
    status,
    statusMessage,
    llmProviderLabel,
    llmModel,
    sendMessage,
    clearMessages,
    reconnect,
  } = useChatSocket(baseUrl, chatHistoryEnabled ?? false)

  const isLoading = status === 'thinking' || status === 'connecting'

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault()
    if (!input.trim() || isLoading) return
    sendMessage(input.trim())
    setInput('')
    inputRef.current?.focus()
  }

  function renderStatusOrWelcome(): React.JSX.Element | null {
    if (status === 'connecting') {
      return (
        <div className="text-center text-sm text-muted-foreground py-8">
          {statusMessage}
        </div>
      )
    }
    if (status === 'error') {
      return (
        <div className="flex flex-col items-center gap-3 py-8">
          <Alert
            variant="destructive"
            className="text-center"
          >
            <AlertDescription className="justify-items-center">
              {statusMessage}
            </AlertDescription>
          </Alert>
          <Button
            variant="link"
            onClick={reconnect}
            className="h-auto p-0 text-xs font-normal text-muted-foreground underline hover:text-foreground"
          >
            {m.common_try_again()}
          </Button>
        </div>
      )
    }
    if (messages.length === 0) {
      return (
        <div className="text-center text-sm text-muted-foreground py-8">
          {m.chat_panel_hello_i_am_lowcodejs_assistant()}
        </div>
      )
    }
    return null
  }

  const statusOrWelcome = renderStatusOrWelcome()

  // The file only exists while `/chat/upload` answers: the chip shows its
  // name in the composer until the message goes out.
  const uploadingName =
    formDataFile(uploadFile.variables?.form.get('file'))?.name ??
    m.chat_panel_uploading_file_fallback()

  function handleKeyDown(e: React.KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit(e)
    }
  }

  async function handleFileUpload(
    e: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = e.target.files?.[0]
    if (!file) return

    // The chat file does not go through the multipart upload: `/chat/upload`
    // transforms it (data URI or PDF text) and discards it, keeping nothing.
    const formData = new FormData()
    formData.append('file', file)

    try {
      // No `Content-Type`: `FormData` builds its own, with the `boundary` that
      // separates the parts, and `request()` knows not to overwrite it.
      const response = await uploadFile.mutateAsync({ form: formData })

      sendMessage(input.trim(), response)
      setInput('')
    } catch (error) {
      handleApiError(error, {
        context: m.feedback_chat_panel_error_uploading_file(),
      })
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div
      data-slot="chat-panel"
      data-testid="chat-panel"
      className="flex h-full flex-col"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold">
            {m.chat_panel_ai_assistant()}
          </h3>
          <p className="text-xs text-muted-foreground">
            {(llmProviderLabel &&
              llmModel &&
              `${llmProviderLabel} · ${llmModel}`) ||
              'LowCodeJS'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={clearMessages}
              title={m.chat_panel_clear_history()}
              aria-label={m.chat_panel_clear_history()}
            >
              <TrashIcon />
            </Button>
          )}
          {sheetClose && (
            <SheetClose
              render={
                <Button
                  aria-label={m.chat_panel_close_chat()}
                  variant="ghost"
                  size="icon-sm"
                />
              }
            >
              <XIcon />
            </SheetClose>
          )}
          {!sheetClose && onClose && (
            <Button
              aria-label={m.chat_panel_close_chat()}
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
            >
              <XIcon />
            </Button>
          )}
        </div>
      </div>

      <MessageScrollerProvider autoScroll>
        <MessageScroller className="h-auto flex-1">
          <MessageScrollerViewport
            aria-label={m.chat_panel_conversation_assistant()}
          >
            <MessageScrollerContent className="gap-3 p-4">
              {statusOrWelcome && (
                <MessageScrollerItem>{statusOrWelcome}</MessageScrollerItem>
              )}
              {messages.map((message) => (
                <MessageScrollerItem
                  key={message.id}
                  messageId={message.id}
                  scrollAnchor={message.role === 'user'}
                >
                  <ChatMessage message={message} />
                </MessageScrollerItem>
              ))}
              {toolActivities.length > 0 && (
                <MessageScrollerItem>
                  <Message align="start">
                    <MessageContent>
                      <Bubble
                        variant="muted"
                        className="max-w-17/20"
                      >
                        <BubbleContent className="flex flex-col gap-1">
                          {toolActivities.map((activity) => (
                            <ToolActivityMarker
                              key={activity.id}
                              activity={activity}
                            />
                          ))}
                        </BubbleContent>
                      </Bubble>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              )}
              {status === 'thinking' && toolActivities.length === 0 && (
                <MessageScrollerItem>
                  <Marker role="status">
                    <MarkerContent className="shimmer">
                      {m.chat_panel_thinking()}
                    </MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <ChatToolProposals
        proposals={proposals}
        onDecide={decideProposal}
      />

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 border-t p-3"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
          className="hidden"
          onChange={(event) => settle(handleFileUpload(event))}
        />
        {uploadFile.isPending && (
          <Attachment
            state="uploading"
            size="xs"
          >
            <AttachmentMedia>
              <PaperclipIcon />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{uploadingName}</AttachmentTitle>
              <AttachmentDescription>
                {m.chat_panel_sending()}
              </AttachmentDescription>
            </AttachmentContent>
          </Attachment>
        )}
        <InputGroup data-disabled={isLoading}>
          <InputGroupTextarea
            ref={inputRef}
            data-testid="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={m.chat_panel_type_message()}
            aria-label={m.chat_panel_message()}
            className="min-h-10 max-h-30 text-sm"
            rows={1}
            disabled={isLoading}
          />
          <InputGroupAddon align="block-end">
            <InputGroupButton
              size="icon-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              title={m.chat_panel_upload_file()}
              aria-label={m.chat_panel_upload_file()}
            >
              <PaperclipIcon />
            </InputGroupButton>
            <InputGroupButton
              aria-label={m.chat_panel_send_message()}
              data-testid="chat-send-btn"
              type="submit"
              variant="default"
              size="icon-sm"
              className="ml-auto"
              disabled={!input.trim() || isLoading}
            >
              <PaperPlaneTiltIcon />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}

/**
 * How each tool state shows in the bubble: a call in progress spins,
 * an error shows the reason, a result only confirms.
 */
const TOOL_ACTIVITY_MARKER = {
  tool_call: {
    role: 'status',
    className: 'text-xs',
    contentClassName: 'shimmer',
    icon: <Spinner className="size-3 text-primary" />,
    text: (activity: ToolActivity): string =>
      m.chat_panel_tool_running({ tool: activity.name.replace(/_/g, ' ') }),
  },
  tool_error: {
    role: undefined,
    className: 'text-xs text-destructive',
    contentClassName: undefined,
    icon: <WarningIcon />,
    text: (activity: ToolActivity): string =>
      m.chat_panel_tool_error({
        error: activity.errorMessage || activity.name,
      }),
  },
  tool_result: {
    role: undefined,
    className: 'text-xs',
    contentClassName: undefined,
    icon: <CheckCircleIcon className="text-success" />,
    text: (activity: ToolActivity): string => activity.name.replace(/_/g, ' '),
  },
} satisfies Record<
  ToolActivity['type'],
  {
    readonly role: 'status' | undefined
    readonly className: string
    readonly contentClassName: string | undefined
    readonly icon: React.JSX.Element
    readonly text: (activity: ToolActivity) => string
  }
>

function ToolActivityMarker({
  activity,
}: {
  readonly activity: ToolActivity
}): React.JSX.Element {
  const marker = TOOL_ACTIVITY_MARKER[activity.type]
  return (
    <Marker
      role={marker.role}
      className={marker.className}
    >
      <MarkerIcon>{marker.icon}</MarkerIcon>
      <MarkerContent className={marker.contentClassName}>
        {marker.text(activity)}
      </MarkerContent>
    </Marker>
  )
}
