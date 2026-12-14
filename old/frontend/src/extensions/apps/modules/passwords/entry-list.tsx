import {
  ArrowSquareOutIcon,
  CopyIcon,
  EyeIcon,
  EyeSlashIcon,
  KeyIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import React from 'react'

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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { passwordEntryQueryOptions } from '#/integrations/tanstack-query/queries/extensions/apps'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { handleApiError } from '#/lib/handle-api-error'
import { formatDateIn } from '#/lib/i18n'
import { refName } from '#/lib/populated-ref'
import { copyText } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'

import type { PasswordEntrySummary } from './passwords-types'

export type PasswordsView = 'table' | 'cards'

export function isPasswordsView(value: unknown): value is PasswordsView {
  return value === 'table' || value === 'cards'
}

const MASK = '••••••••••••'

function CopyButton({
  value,
  label,
}: {
  value: string
  label: string
}): React.JSX.Element {
  const title = m.queue_passwords_copy_named({ label: label.toLowerCase() })
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={title}
      aria-label={title}
      onClick={detached(() =>
        copyText(value, {
          title: m.queue_passwords_copied_named({ label }),
          kind: 'success',
        }),
      )}
    >
      <CopyIcon />
    </Button>
  )
}

// Actions of the table row and the card: the same entry with the same two
// callbacks, only who draws changes.
type PasswordEntryProps = {
  entry: PasswordEntrySummary
  canEdit: boolean
  onEdit: (entry: PasswordEntrySummary) => void
  onDelete: (entry: PasswordEntrySummary) => void
}

function RowActions({
  entry,
  canEdit,
  onEdit,
  onDelete,
}: PasswordEntryProps): React.JSX.Element | null {
  if (!canEdit) return null
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        title={m.common_edit()}
        aria-label={m.common_edit()}
        onClick={() => onEdit(entry)}
      >
        <PencilIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        title={m.common_delete()}
        aria-label={m.common_delete()}
        onClick={() => onDelete(entry)}
      >
        <TrashIcon />
      </Button>
    </div>
  )
}

/**
 * The navigable address of an entry, or `null` when it is not one.
 *
 * The `url` is free text written by any channel member, and the vault
 * shows it in two places: table and card. Without the guard, a `javascript:`
 * saved there runs on the click of whoever opens the vault (stored XSS).
 *
 * The guard lives here, and not inside each `<a>`, for the same reason as
 * `resolveInitialMenuRoute`: there are two render points today and nothing prevents a
 * third tomorrow, and one of them forgetting the check would give no symptom at all.
 */
export function resolveEntryHref(url: string): string | null {
  if (!isSafeHref(url)) return null
  return url
}

function EntryUrl({
  url,
  className,
}: {
  url: string
  className?: string
}): React.JSX.Element {
  const href = resolveEntryHref(url)

  if (href === null) {
    return (
      <span className={cn('text-muted-foreground truncate', className)}>
        {url}
      </span>
    )
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'text-muted-foreground hover:text-foreground inline-flex items-center gap-1',
        className,
      )}
    >
      <ArrowSquareOutIcon className="size-3 shrink-0" />
      <span className="truncate">{url}</span>
    </a>
  )
}

/**
 * The masked password, read from the API only on click: reveal shows it and
 * hide drops it; copy reads, copies and keeps nothing. The listing no longer
 * carries the secret.
 */
function SecretCell({
  entry,
}: {
  entry: PasswordEntrySummary
}): React.JSX.Element {
  const queryClient = useQueryClient()
  const [secret, setSecret] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(false)
  const reveal = secret !== null
  let revealTitle: string = m.queue_passwords_reveal()
  if (reveal) revealTitle = m.queue_passwords_hide()
  const copyTitle = m.queue_passwords_copy_named({
    label: m.common_password().toLowerCase(),
  })

  async function readSecret(): Promise<string | null> {
    setLoading(true)
    try {
      const full = await queryClient.query(
        passwordEntryQueryOptions(entry.channel, entry._id),
      )
      return full.secret
    } catch (error) {
      handleApiError(error, { context: m.queue_passwords_entry_read_error() })
      return null
    } finally {
      setLoading(false)
    }
  }

  async function toggleReveal(): Promise<void> {
    if (reveal) {
      setSecret(null)
      return
    }
    setSecret(await readSecret())
  }

  async function copySecret(): Promise<void> {
    const value = await readSecret()
    if (value === null) return
    await copyText(value, {
      title: m.queue_passwords_copied_named({ label: m.common_password() }),
      kind: 'success',
    })
  }

  return (
    <div className="flex items-center gap-1">
      <span className="truncate font-mono">
        {reveal && secret}
        {!reveal && MASK}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        title={revealTitle}
        aria-label={revealTitle}
        disabled={loading}
        onClick={detached(toggleReveal)}
      >
        {reveal && <EyeSlashIcon />}
        {!reveal && <EyeIcon />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        title={copyTitle}
        aria-label={copyTitle}
        disabled={loading}
        onClick={detached(copySecret)}
      >
        <CopyIcon />
      </Button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Table (main view, like the other applications)
// ---------------------------------------------------------------------------

type EntryTableProps = Merge<
  Omit<PasswordEntryProps, 'entry'>,
  { entries: Array<PasswordEntrySummary> }
>

function EntryTable({
  entries,
  canEdit,
  onEdit,
  onDelete,
}: EntryTableProps): React.JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{m.common_title()}</TableHead>
          <TableHead>{m.common_user()}</TableHead>
          <TableHead>{m.common_password()}</TableHead>
          <TableHead>{m.queue_entry_list_url()}</TableHead>
          <TableHead>{m.queue_entry_list_updated()}</TableHead>
          {canEdit && (
            <TableHead className="w-24 text-right">
              {m.common_actions()}
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry._id}>
            <TableCell className="max-w-48">
              <p className="truncate font-medium">{entry.title}</p>
              <p className="text-muted-foreground truncate text-xs">
                {refName(entry.author)}
              </p>
            </TableCell>
            <TableCell className="max-w-40">
              {entry.username && (
                <div className="flex items-center gap-1">
                  <span className="truncate font-mono">{entry.username}</span>
                  <CopyButton
                    value={entry.username}
                    label={m.common_user()}
                  />
                </div>
              )}
              {!entry.username && (
                <span className="text-muted-foreground">
                  {m.common_not_provided()}
                </span>
              )}
            </TableCell>
            <TableCell className="max-w-48">
              <SecretCell entry={entry} />
            </TableCell>
            <TableCell className="max-w-40">
              {entry.url && <EntryUrl url={entry.url} />}
              {!entry.url && (
                <span className="text-muted-foreground">
                  {m.common_not_provided()}
                </span>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap text-xs">
              {formatDateIn(entry.updatedAt, 'dd/MM/yyyy')}
            </TableCell>
            {canEdit && (
              <TableCell className="text-right">
                <RowActions
                  entry={entry}
                  canEdit={canEdit}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// ---------------------------------------------------------------------------
// Cards (alternative view)
// ---------------------------------------------------------------------------

function EntryCard({
  entry,
  canEdit,
  onEdit,
  onDelete,
}: PasswordEntryProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="truncate">{entry.title}</CardTitle>
        {entry.url && (
          <CardDescription className="min-w-0">
            <EntryUrl
              url={entry.url}
              className="text-xs"
            />
          </CardDescription>
        )}
        {canEdit && (
          <CardAction>
            <RowActions
              entry={entry}
              canEdit={canEdit}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {entry.username && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground shrink-0">
              {m.common_user()}
            </span>
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono">{entry.username}</span>
              <CopyButton
                value={entry.username}
                label={m.common_user()}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground shrink-0">
            {m.common_password()}
          </span>
          <SecretCell entry={entry} />
        </div>

        {entry.notes && (
          <p className="bg-muted/50 text-muted-foreground whitespace-pre-wrap rounded-md p-2 text-xs">
            {entry.notes}
          </p>
        )}
      </CardContent>

      <CardFooter className="text-muted-foreground text-xs">
        {m.queue_entry_list_by()} {refName(entry.author)} ·{' '}
        {formatDateIn(entry.updatedAt, 'dd/MM/yyyy HH:mm:ss')}
      </CardFooter>
    </Card>
  )
}

// ---------------------------------------------------------------------------

type EntryListProps = Merge<
  EntryTableProps,
  { isLoading: boolean; view: PasswordsView }
>

export function EntryList({
  entries,
  isLoading,
  canEdit,
  view,
  onEdit,
  onDelete,
}: EntryListProps): React.JSX.Element {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2 p-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton
            key={i}
            className="h-12 w-full"
          />
        ))}
      </div>
    )
  }

  if (entries.length === 0) {
    return (
      <Empty className="py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <KeyIcon />
          </EmptyMedia>
          <EmptyTitle>{m.queue_entry_list_no_password_channel()}</EmptyTitle>
          <EmptyDescription>
            {canEdit &&
              m.queue_entry_list_add_first_password_encrypted_database()}
            {!canEdit && m.queue_entry_list_have_read_access_but_there()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  if (view === 'cards') {
    return (
      <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
        {entries.map((entry) => (
          <EntryCard
            key={entry._id}
            entry={entry}
            canEdit={canEdit}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="p-2">
      <EntryTable
        entries={entries}
        canEdit={canEdit}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </div>
  )
}
