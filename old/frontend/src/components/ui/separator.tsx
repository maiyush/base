import { Separator as SeparatorPrimitive } from '@base-ui/react/separator'

import { cn } from '#/lib/cn'

function Separator({
  className,
  orientation = 'horizontal',
  ...props
}: SeparatorPrimitive.Props): React.JSX.Element {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        // casa: `data-[orientation=…]`: Base UI sets `data-orientation`, and the theme has no `data-horizontal` variant
        'shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch',
        className,
      )}
      {...props}
    />
  )
}

export { Separator }
