/**
 * The dashboard metric card. The `/dashboard` route and the `apps/dashboard`
 * extension module drew the same component, byte by byte.
 *
 * Not `common/stat-card/`: that one is a compact row, this one is a card
 * with a header and the number formatted for pt-BR. Both were `StatCard`.
 */
import type { Icon } from '@phosphor-icons/react'

import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { formatCount } from '#/lib/br-number'

type MetricCardProps = {
  readonly title: string
  readonly value: number
  readonly icon: Icon
  readonly description?: string
}

export function MetricCard({
  title,
  value,
  icon: Icon,
  description,
}: MetricCardProps): React.JSX.Element {
  const displayValue = formatCount(value)

  return (
    // No hover shadow (the card is not clickable) and no tinted square
    // around the icon: both were decoration (`_standards/frontend.md` §10.8).
    <Card data-testid={`stat-card-${title}`}>
      <CardHeader className="items-center">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <CardAction>
          <Icon className="size-4 text-muted-foreground" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{displayValue}</div>
        {description && (
          <p className="text-xs text-muted-foreground mt-1">{description}</p>
        )}
      </CardContent>
    </Card>
  )
}
