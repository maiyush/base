import { FileCodeIcon } from '@phosphor-icons/react'
import React from 'react'

import { isRecord, isUnknownList } from '#/lib/payload-guard'

type JsonBlockProps = {
  /** The label above the block ("Conteúdo", "Erros por campo"). */
  readonly title: string
  readonly value: unknown
  /** Text shown when there is nothing to show. */
  readonly emptyMessage: string
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    // Circular reference: showing something beats crashing the screen.
    return String(value)
  }
}

// `value` is raw JSON of a log (`unknown` on purpose: any shape the API kept).
function hasContent(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (isUnknownList(value)) return value.length > 0
  if (isRecord(value)) return Object.keys(value).length > 0
  return true
}

/** Formatted raw JSON block, with its own label and empty state. */
export function JsonBlock({
  title,
  value,
  emptyMessage,
}: JsonBlockProps): React.JSX.Element {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <FileCodeIcon className="size-3.5" />
        {title}
      </div>
      {hasContent(value) && (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">
          {formatJson(value)}
        </pre>
      )}
      {!hasContent(value) && (
        <p className="rounded-md border bg-muted/30 p-3 text-xs italic text-muted-foreground">
          {emptyMessage}
        </p>
      )}
    </div>
  )
}
