import React from 'react'

type MetaRowProps = {
  readonly label: string
  readonly value: React.ReactNode
}

/**
 * Label/value row of a metadata block. Meant to stack inside a
 * `<div className="rounded-md border bg-muted/30">`; the bottom border is
 * dropped on the last row.
 */
export function MetaRow({ label, value }: MetaRowProps): React.JSX.Element {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 sm:grid-cols-[140px_minmax(0,1fr)] border-b border-border/60 px-3 py-2 last:border-b-0">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <span className="text-sm break-words">{value}</span>
    </div>
  )
}
