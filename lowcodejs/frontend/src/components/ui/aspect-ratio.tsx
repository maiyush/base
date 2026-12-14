import { cn } from '#/lib/cn'
import type { CSSVariables } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

function AspectRatio({
  ratio,
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  { readonly ratio: number }
>): React.JSX.Element {
  // casa: typed CSS variable instead of `as React.CSSProperties` (typescript.md: no `as`)
  const style: CSSVariables = { '--ratio': ratio }
  return (
    <div
      data-slot="aspect-ratio"
      style={style}
      className={cn('relative aspect-(--ratio)', className)}
      {...props}
    />
  )
}

export { AspectRatio }
