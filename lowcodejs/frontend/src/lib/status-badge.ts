import type { VariantProps } from 'class-variance-authority'

import type { badgeVariants } from '#/components/ui/badge'
import type { USER_STATUS } from '#/lib/entity'
import type { ValueOf } from '@lowcodejs/shared'

/**
 * The single status -> color table. The screens wrote the palette by hand
 * (light green with dark green text), and the same status came out with
 * different colors: "Ativo" was green in the users list and blue in the detail.
 * Only a `Badge` variant goes here, which comes from the `--success`,
 * `--warning`, `--info` and `--destructive` tokens (light and dark).
 */
export type BadgeVariant = NonNullable<
  VariantProps<typeof badgeVariants>['variant']
>

export const USER_STATUS_BADGE: Record<
  ValueOf<typeof USER_STATUS>,
  BadgeVariant
> = {
  ACTIVE: 'success',
  INACTIVE: 'secondary',
}

/** HTTP method: read green, create blue, update amber, delete red. */
export const HTTP_METHOD_BADGE: Record<string, BadgeVariant> = {
  GET: 'success',
  POST: 'info',
  PUT: 'warning',
  PATCH: 'warning',
  DELETE: 'destructive',
}

/** 5xx is a server error; 4xx, a client one. */
export function httpStatusBadge(status: number): BadgeVariant {
  if (status >= 500) return 'destructive'
  return 'warning'
}

/** The `StatCard` icon square, in the same tokens. */
export const STAT_ACCENT = {
  info: 'bg-info/15 text-info',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/20 text-warning-text',
  destructive: 'bg-destructive/15 text-destructive',
} as const
