import type { Icon } from '@phosphor-icons/react'
import React from 'react'

import { Card, CardContent } from '#/components/ui/card'
import { cn } from '#/lib/cn'

type StatCardProps = {
  readonly label: string
  readonly value: string | number
  readonly icon: Icon
  readonly accentClass?: string
}

export function StatCard({
  label,
  value,
  icon: Icon,
  accentClass,
}: StatCardProps): React.JSX.Element {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div
          className={cn(
            'flex size-10 items-center justify-center rounded-md',
            accentClass ?? 'bg-primary/10 text-primary',
          )}
        >
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="text-xl font-semibold leading-tight">{value}</p>
        </div>
      </CardContent>
    </Card>
  )
}
