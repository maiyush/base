import { CheckIcon, XIcon } from '@phosphor-icons/react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import type { ToolDecision, ToolProposal } from '#/hooks/use-chat-socket'
import { CHAT_TOOL_DECISION } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

type ChatToolProposalsProps = {
  readonly proposals: ReadonlyArray<ToolProposal>
  readonly onDecide: (id: string, decision: ToolDecision) => void
}

/**
 * The writes the assistant asked for that wait for the user
 * (`docs/DECISIONS.md` #37). Nothing is saved without Aprovar; without an answer, the
 * server expires the proposal and the card leaves.
 *
 * The `aria-live` region stays always mounted, empty or not: the screen reader only
 * announces what changes inside a region that already existed when the content
 * arrived. Focus is not stolen; Aprovar and Recusar are native buttons, in the
 * tab order.
 */
export function ChatToolProposals({
  proposals,
  onDecide,
}: ChatToolProposalsProps): React.JSX.Element {
  return (
    <div
      data-slot="chat-tool-proposals"
      aria-live="polite"
      className="flex flex-col gap-2 border-t p-3 empty:border-t-0 empty:p-0"
    >
      {proposals.map((proposal) => (
        <ChatToolProposal
          key={proposal.id}
          proposal={proposal}
          onDecide={onDecide}
        />
      ))}
    </div>
  )
}

function ChatToolProposal({
  proposal,
  onDecide,
}: {
  readonly proposal: ToolProposal
  readonly onDecide: ChatToolProposalsProps['onDecide']
}): React.JSX.Element {
  const titleId = `tool-proposal-${proposal.id}`
  const args = Object.entries(proposal.args)

  return (
    <Card
      size="sm"
      role="group"
      aria-labelledby={titleId}
      data-testid="chat-tool-proposal"
    >
      <CardHeader>
        <CardTitle id={titleId}>
          {m.chat_tool_proposal_assistant_wants_run({ title: proposal.title })}
        </CardTitle>
        {proposal.description && (
          <CardDescription>{proposal.description}</CardDescription>
        )}
        {proposal.destructive && (
          <CardAction>
            <Badge variant="destructive">
              {m.chat_tool_proposal_may_delete_data()}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {args.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {m.chat_tool_proposal_no_parameters()}
          </p>
        )}
        {args.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {args.map(([name, value]) => (
              <div
                key={name}
                className="contents"
              >
                <dt className="font-medium text-muted-foreground">{name}</dt>
                <dd className="break-all font-mono">{JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {m.chat_tool_proposal_nothing_saved_without_approval_no({
            value: Math.round(proposal.expiresInSeconds / 60),
          })}
        </p>
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          size="sm"
          disabled={proposal.deciding}
          onClick={() => onDecide(proposal.id, CHAT_TOOL_DECISION.APPROVE)}
        >
          <CheckIcon />
          {m.chat_tool_proposal_approve()}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={proposal.deciding}
          onClick={() => onDecide(proposal.id, CHAT_TOOL_DECISION.REJECT)}
        >
          <XIcon />
          {m.chat_tool_proposal_decline()}
        </Button>
      </CardFooter>
    </Card>
  )
}
