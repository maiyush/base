import {
  CopyIcon,
  RobotIcon,
  ShieldCheckIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '#/components/ui/item'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useAiAccessCreateMutation,
  useAiAccessRevokeMutation,
} from '#/integrations/tanstack-query/mutations/ai-access'
import { aiAccessesQueryOptions } from '#/integrations/tanstack-query/queries/ai-access'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { formatDate } from '#/lib/i18n'
import { copyText } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceAiAccessCreateResponse } from '@lowcodejs/shared'

type AiAccessModalProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly tableSlug: string }
>

const EXPIRATIONS: ReadonlyArray<{
  readonly value: string
  readonly label: string
}> = [
  {
    value: '30',
    get label(): string {
      return m.tables_ai_access_validity_30()
    },
  },
  {
    value: '90',
    get label(): string {
      return m.tables_ai_access_validity_90()
    },
  },
  {
    value: '365',
    get label(): string {
      return m.tables_ai_access_validity_365()
    },
  },
]

/**
 * Builds the command the user pastes into the terminal.
 *
 * **The secret goes in a header, not in the URL.** A request URL is recorded
 * in the installation error history and action log, which any
 * administrator opens; the header goes through neither. The command is still
 * a single paste, which was the requirement.
 */
function buildCommand(created: WorkspaceAiAccessCreateResponse): string {
  const parts = [
    'claude mcp add --transport http',
    created.name,
    created.mcpUrl,
    `--header "Authorization: Bearer ${created.secret}"`,
  ]

  // Without an active workspace the board lives in the installation plan, and sending an empty
  // header would get the connection rejected — the credential is checked against the
  // request plan.
  if (created.workspace) {
    parts.push(`--header "X-Workspace: ${created.workspace}"`)
  }

  return parts.join(' ')
}

/**
 * "Conectar IA": generates the credential that lets an agent read and write **this**
 * board, acting as whoever generated it.
 *
 * What the screen must make clear, because it cannot be found out later: the
 * agent shows up as you in everything it does, it never deletes a card, and the secret
 * shows only once.
 */
export function AiAccessModal({
  opener,
  tableSlug,
}: AiAccessModalProps): React.JSX.Element {
  return (
    <Dialog handle={opener.handle}>
      <DialogContent
        finalFocus={opener.finalFocus}
        className="w-full sm:max-w-2xl max-h-dialog overflow-y-auto"
        data-testid="ai-access-modal"
      >
        <AiAccessContent tableSlug={tableSlug} />
      </DialogContent>
    </Dialog>
  )
}

/**
 * Mounted only with the modal open (`DialogContent` unmounts on close): the
 * list does not go out in a GET on every table opening, and the generated secret, which
 * lives in this state, dies on close -- reopening does not show it again.
 */
function AiAccessContent({
  tableSlug,
}: {
  readonly tableSlug: string
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [label, setLabel] = React.useState('')
  const [expiresIn, setExpiresIn] = React.useState('90')
  const [created, setCreated] =
    React.useState<WorkspaceAiAccessCreateResponse | null>(null)

  const list = useQuery(aiAccessesQueryOptions(tableSlug))

  const create = useAiAccessCreateMutation()
  const revoke = useAiAccessRevokeMutation()

  const invalidate = async (): Promise<void> => {
    await invalidateResources(queryClient, [['tableAiAccess', tableSlug]])
  }

  const handleCreate = async (): Promise<void> => {
    if (!label.trim()) {
      toast.error(m.tables_ai_access_modal_give_credential_name(), {
        description: m.tables_ai_access_modal_how_recognize_list(),
      })
      return
    }

    try {
      const result = await create.mutateAsync({
        slug: tableSlug,
        label: label.trim(),
        expiresInDays: Number(expiresIn),
      })

      setCreated(result)
      // The secret stays only in the modal state, which dies with it. The mutation would
      // keep it in the MutationCache while the modal is open.
      create.reset()
      setLabel('')
      await invalidate()
    } catch {
      toast.error(m.tables_ai_access_modal_could_not_generate_credential())
    }
  }

  const handleCopy = (): void => {
    if (!created) return

    void copyText(buildCommand(created), {
      title: m.tables_ai_access_command_copied(),
      description: m.tables_ai_access_command_copied_description(),
    })
  }

  const handleRevoke = (_id: string, close: () => void): void => {
    revoke.mutate(
      { slug: tableSlug, _id },
      {
        onSuccess() {
          void invalidate()
          toast.success(m.tables_ai_access_modal_credential_revoked(), {
            description:
              m.tables_ai_access_modal_agents_next_call_already_refused(),
          })
          close()
        },
        onError() {
          toast.error(m.tables_ai_access_modal_could_not_revoke_credential())
        },
      },
    )
  }

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <RobotIcon className="size-5" />
          {m.tables_ai_access_modal_connect_ai_board()}
        </DialogTitle>
        <DialogDescription>
          {m.tables_ai_access_modal_generates_access_claude_read_write()}
        </DialogDescription>
      </DialogHeader>

      <Alert>
        <ShieldCheckIcon />
        <AlertDescription>
          <p>
            {m.tables_ai_access_modal_agent()}{' '}
            <strong>
              {m.tables_ai_access_modal_read_create_edit_move_comment()}
            </strong>{' '}
            {m.tables_ai_access_modal_cards_board_nothing_beyond()}
          </p>
          <p>
            <strong>{m.tables_ai_access_modal_never_deletes_card()}</strong>{' '}
            {m.tables_ai_access_modal_there_no_removal_tool_call()}
          </p>
          <p>{m.tables_ai_access_modal_only_reaches_what_reach_same()}</p>
        </AlertDescription>
      </Alert>

      {created && (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <p className="text-sm font-medium">
            {m.tables_ai_access_modal_paste_command_terminal_shown_only()}
          </p>
          <div className="flex items-start gap-2">
            <code className="flex-1 text-xs font-mono bg-muted px-2 py-2 rounded break-all">
              {buildCommand(created)}
            </code>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              onClick={handleCopy}
              title={m.tables_ai_access_modal_copy_command()}
              aria-label={m.tables_ai_access_modal_copy_command()}
            >
              <CopyIcon />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {m.tables_ai_access_modal_closed_without_copying_secret_cannot()}
          </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <Field className="flex-1">
          <FieldLabel htmlFor="ai-access-label">
            {m.tables_ai_access_modal_credential_name()}
          </FieldLabel>
          <Input
            id="ai-access-label"
            value={label}
            placeholder={m.tables_ai_access_modal_claude_my_laptop()}
            maxLength={80}
            onChange={(event) => setLabel(event.target.value)}
            disabled={create.isPending}
          />
        </Field>

        <Field className="sm:w-40">
          <FieldLabel htmlFor="ai-access-validity">
            {m.tables_ai_access_modal_validity()}
          </FieldLabel>
          <Select
            items={EXPIRATIONS}
            value={expiresIn}
            onValueChange={(value) => setExpiresIn(String(value))}
            disabled={create.isPending}
          >
            <SelectTrigger id="ai-access-validity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent />
          </Select>
        </Field>

        <Button
          type="button"
          onClick={detached(handleCreate)}
          disabled={create.isPending}
        >
          {create.isPending && <Spinner data-icon="inline-start" />}
          <span>{m.tables_ai_access_modal_generate_access()}</span>
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          {m.tables_ai_access_modal_credentials_board()}
        </p>

        {list.isLoading && (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {!list.isLoading && (list.data?.data.length ?? 0) === 0 && (
          <p className="text-sm text-muted-foreground">
            {m.tables_ai_access_modal_no_credential_generated_yet_use()}
          </p>
        )}

        {(list.data?.data.length ?? 0) > 0 && (
          <ItemGroup className="gap-2">
            {list.data?.data.map((access) => (
              <Item
                key={access._id}
                role="listitem"
                variant="outline"
              >
                <ItemContent className="min-w-0">
                  <ItemTitle className="w-full min-w-0">
                    <span className="truncate">{access.label}</span>
                    {access.revokedAt && (
                      <Badge variant="secondary">
                        {m.tables_ai_access_modal_revoked()}
                      </Badge>
                    )}
                  </ItemTitle>
                  <ItemDescription className="text-xs font-mono">
                    {m.tables_ai_access_modal_expires({
                      tokenPrefix: access.tokenPrefix,
                      value: formatDate(access.expiresAt),
                    })}
                  </ItemDescription>
                  <ItemDescription className="text-xs">
                    {access.usageCount === 0 &&
                      m.tables_ai_access_modal_never_used()}
                    {access.usageCount > 0 &&
                      m.tables_ai_access_modal_calls_last_used({
                        usageCount: access.usageCount,
                        value: formatDate(access.lastUsedAt),
                      })}
                  </ItemDescription>
                </ItemContent>

                {!access.revokedAt && (
                  <ItemActions>
                    <ConfirmDialog
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={revoke.isPending}
                        >
                          <TrashIcon data-icon="inline-start" />
                          <span>{m.tables_ai_access_modal_revoke()}</span>
                        </Button>
                      }
                      isPending={revoke.isPending}
                      onConfirm={(close) => handleRevoke(access._id, close)}
                    >
                      <ConfirmDialogHeader>
                        <ConfirmDialogTitle>
                          {m.tables_ai_access_modal_revoke_credential()}
                        </ConfirmDialogTitle>
                        <ConfirmDialogDescription>
                          {m.tables_ai_access_modal_agent_uses_loses_access_next(
                            { label: access.label },
                          )}
                        </ConfirmDialogDescription>
                      </ConfirmDialogHeader>
                      <ConfirmDialogFooter>
                        <ConfirmDialogCancel />
                        <ConfirmDialogConfirm>
                          {m.tables_ai_access_modal_revoke()}
                        </ConfirmDialogConfirm>
                      </ConfirmDialogFooter>
                    </ConfirmDialog>
                  </ItemActions>
                )}
              </Item>
            ))}
          </ItemGroup>
        )}
      </div>
    </React.Fragment>
  )
}
