import { MinusIcon } from '@phosphor-icons/react'
import { OTPInput, OTPInputContext } from 'input-otp'
import * as React from 'react'

import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

function InputOTP({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<typeof OTPInput> & {
  // `&`, not `Merge`: the OTPInput props are a union (`render` or
  // `children`), and `Merge` would only keep the common keys.
  // casa: readonly prop; `&`, not `Merge`, because the OTPInput props are a union
  readonly containerClassName?: string
}): React.JSX.Element {
  return (
    <OTPInput
      data-slot="input-otp"
      containerClassName={cn(
        // casa: older registry container classes (`gap-2`, no `cn-input-otp`); resync needs a browser check
        'flex items-center gap-2 has-disabled:opacity-50',
        containerClassName,
      )}
      className={cn('disabled:cursor-not-allowed', className)}
      spellCheck={false}
      {...props}
    />
  )
}

function InputOTPGroup({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="input-otp-group"
      className={cn(
        'flex items-center rounded-lg has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

function InputOTPSlot({
  index,
  className,
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'div'>,
  { readonly index: number }
>): React.JSX.Element {
  const inputOTPContext = React.useContext(OTPInputContext)
  const { char, hasFakeCaret, isActive } = inputOTPContext?.slots[index] ?? {}

  return (
    <div
      data-slot="input-otp-slot"
      data-active={isActive}
      className={cn(
        // casa: `transition` instead of the registry `transition-all`
        'border-input relative flex size-8 items-center justify-center border-y border-r text-sm transition outline-none dark:bg-input/30',
        'first:rounded-l-lg first:border-l last:rounded-r-lg',
        'data-[active=true]:border-ring data-[active=true]:ring-ring/50 data-[active=true]:z-10 data-[active=true]:ring-3',
        'aria-invalid:border-destructive data-[active=true]:aria-invalid:border-destructive data-[active=true]:aria-invalid:ring-destructive/20 dark:data-[active=true]:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {/* casa: `motion-reduce` (frontend.md §10.5) */}
          <div className="animate-caret-blink motion-reduce:animate-none bg-foreground h-4 w-px duration-1000" />
        </div>
      )}
    </div>
  )
}

function InputOTPSeparator({
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="input-otp-separator"
      role="separator"
      className="flex items-center [&_svg:not([class*='size-'])]:size-4"
      {...props}
    >
      <MinusIcon />
    </div>
  )
}

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator }
