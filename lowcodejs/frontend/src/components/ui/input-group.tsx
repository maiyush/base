import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import { useFieldInvalid } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

function InputGroup({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        // casa: older registry classes and input padding (`pl-2`/`pr-2`); resync needs a browser check
        'group/input-group border-input dark:bg-input/30 relative flex w-full items-center rounded-lg border transition-colors outline-none has-disabled:bg-input/50 has-disabled:opacity-50 dark:has-disabled:bg-input/80',
        'h-8 pointer-coarse:h-11 min-w-0 has-[>textarea]:h-auto',
        // Search inside the combobox popup: the popup already has a frame.
        // casa: no second frame on the search inside the combobox popup
        'in-data-[slot=combobox-content]:focus-within:border-inherit in-data-[slot=combobox-content]:focus-within:ring-0',

        // Variants based on alignment.
        'has-[>[data-align=inline-start]]:[&>input]:pl-2',
        'has-[>[data-align=inline-end]]:[&>input]:pr-2',
        'has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:[&>input]:pb-3',
        'has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:[&>input]:pt-3',

        // Focus state.
        'has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-ring/50 has-[[data-slot=input-group-control]:focus-visible]:ring-3',

        // Error state.
        'has-[[data-slot][aria-invalid=true]]:ring-3 has-[[data-slot][aria-invalid=true]]:ring-destructive/20 has-[[data-slot][aria-invalid=true]]:border-destructive dark:has-[[data-slot][aria-invalid=true]]:ring-destructive/40',

        className,
      )}
      {...props}
    />
  )
}

const inputGroupAddonVariants = cva(
  "text-muted-foreground flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium select-none [&>svg:not([class*='size-'])]:size-4 [&>kbd]:rounded-[calc(var(--radius)-5px)] group-data-[disabled=true]/input-group:opacity-50",
  {
    variants: {
      align: {
        'inline-start':
          'order-first pl-2 has-[>button]:ml-[-0.3rem] has-[>kbd]:ml-[-0.15rem]',
        'inline-end':
          'order-last pr-2 has-[>button]:mr-[-0.3rem] has-[>kbd]:mr-[-0.15rem]',
        'block-start':
          // casa: older registry addon spacing; resync needs a browser check
          'order-first w-full justify-start px-3 pt-3 [.border-b]:pb-3 group-has-[>input]/input-group:pt-2.5',
        'block-end':
          // casa: older registry addon spacing; resync needs a browser check
          'order-last w-full justify-start px-3 pb-3 [.border-t]:pt-3 group-has-[>input]/input-group:pb-2.5',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  },
)

function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  VariantProps<typeof inputGroupAddonVariants>
>): React.JSX.Element {
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- a click on the addon padding forwards focus to the input, which the keyboard reaches directly
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        // casa: `instanceof` narrowing instead of `as HTMLElement` (typescript.md: no `as`)
        if (e.target instanceof Element && e.target.closest('button')) {
          return
        }
        e.currentTarget.parentElement?.querySelector('input')?.focus()
      }}
      {...props}
    />
  )
}

const inputGroupButtonVariants = cva(
  'text-sm shadow-none flex gap-2 items-center',
  {
    variants: {
      size: {
        // casa: older registry button sizes; resync needs a browser check
        xs: "h-6 gap-1 px-2 rounded-[calc(var(--radius)-5px)] [&>svg:not([class*='size-'])]:size-3.5 has-[>svg]:px-2",
        sm: 'h-8 px-2.5 gap-1.5 rounded-md has-[>svg]:px-2.5',
        'icon-xs':
          // casa: older registry icon-xs radius; resync needs a browser check
          'size-6 rounded-[calc(var(--radius)-5px)] p-0 has-[>svg]:p-0',
        'icon-sm': 'size-8 p-0 has-[>svg]:p-0',
      },
    },
    defaultVariants: {
      size: 'xs',
    },
  },
)

function InputGroupButton({
  className,
  type = 'button',
  variant = 'ghost',
  size = 'xs',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Omit<React.ComponentProps<typeof Button>, 'size'>,
  VariantProps<typeof inputGroupButtonVariants>
>): React.JSX.Element {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  )
}

function InputGroupText({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      className={cn(
        "text-muted-foreground flex items-center gap-2 text-sm [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  )
}

// casa: `render` swaps the input for another control (e.g. IMaskInput) with the same classes and Field state
// Only the `render` path uses these: the default `Input` already brings its own base.
const inputGroupRenderBaseClasses =
  'placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground h-8 pointer-coarse:h-11 w-full min-w-0 px-2.5 py-1 text-base transition-colors outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm'

const inputGroupControlClasses =
  'flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 disabled:bg-transparent dark:bg-transparent dark:disabled:bg-transparent'

/**
 * `render` swaps the `<input>` for another control (e.g. `IMaskInput`) with the
 * same classes, `data-slot` and `aria-invalid` from the Field. Without `render`, it is
 * the usual `Input`.
 */
function InputGroupInput({
  className,
  render,
  ref,
  ...props
}: useRender.ComponentProps<'input'>): React.ReactElement {
  const fieldInvalid = useFieldInvalid()
  return useRender({
    defaultTagName: 'input',
    render: render ?? <Input />,
    ref,
    props: mergeProps<'input'>(
      {
        className: cn(
          render !== undefined && inputGroupRenderBaseClasses,
          inputGroupControlClasses,
          className,
        ),
      },
      props,
      {
        // casa: `aria-invalid` from the Field, after the caller's props
        'aria-invalid': props['aria-invalid'] ?? (fieldInvalid || undefined),
      },
    ),
    state: {
      slot: 'input-group-control',
    },
  })
}

function InputGroupTextarea({
  className,
  ...props
}: React.ComponentProps<'textarea'>): React.JSX.Element {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        'flex-1 resize-none rounded-none border-0 bg-transparent py-2 shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 disabled:bg-transparent dark:bg-transparent dark:disabled:bg-transparent',
        className,
      )}
      {...props}
    />
  )
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
}
