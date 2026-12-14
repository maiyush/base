'use client'

import { Toggle as TogglePrimitive } from '@base-ui/react/toggle'
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { toggleVariants } from '#/components/ui/toggle'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

// casa: hand-written segmented control, without the registry `spacing`/`orientation`; resync needs a browser check
// Hand-written in the base-nova style: the registry (ui.shadcn.com) is not
// reachable from here. The group publishes variant/size through context, as in
// shadcn, so the items do not repeat the prop. Without the registry `spacing`:
// the items are joined (segmented control), which is the only use here.

type ToggleGroupContextValue = VariantProps<typeof toggleVariants>

const ToggleGroupContext = React.createContext<ToggleGroupContextValue>({
  size: 'default',
  variant: 'default',
})

function ToggleGroup({
  className,
  variant,
  size,
  children,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  ToggleGroupPrimitive.Props,
  VariantProps<typeof toggleVariants>
>): React.JSX.Element {
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      className={cn(
        // casa: segmented control: items joined, no `--gap`
        'group/toggle-group flex w-fit items-center rounded-lg data-[variant=outline]:shadow-xs',
        className,
      )}
      {...props}
    >
      {/* casa: context as the provider (React 19), variant and size only */}
      <ToggleGroupContext value={{ variant, size }}>
        {children}
      </ToggleGroupContext>
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  TogglePrimitive.Props,
  VariantProps<typeof toggleVariants>
>): React.JSX.Element {
  // casa: `use` instead of `useContext` (React 19)
  const context = React.use(ToggleGroupContext)

  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        // casa: segmented item: square inner corners, joined borders
        'w-auto min-w-0 shrink-0 rounded-none px-3 shadow-none first:rounded-l-lg last:rounded-r-lg focus:z-10 focus-visible:z-10 data-[variant=outline]:border-l-0 data-[variant=outline]:first:border-l',
        className,
      )}
      {...props}
    >
      {children}
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem }
