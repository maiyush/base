import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import { createContext, use } from 'react'

import { Label } from '#/components/ui/label'
import { Separator } from '#/components/ui/separator'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

function FieldSet({
  className,
  ...props
}: React.ComponentProps<'fieldset'>): React.JSX.Element {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        // casa: older registry spacing (`gap-6`); resync needs a browser check
        'flex flex-col gap-6',
        'has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3',
        className,
      )}
      {...props}
    />
  )
}

function FieldLegend({
  className,
  variant = 'legend',
  ...props
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  React.ComponentProps<'legend'>,
  { readonly variant?: 'legend' | 'label' }
>): React.JSX.Element {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        // casa: older registry spacing (`mb-3`); resync needs a browser check
        'mb-3 font-medium',
        'data-[variant=legend]:text-base',
        'data-[variant=label]:text-sm',
        className,
      )}
      {...props}
    />
  )
}

function FieldGroup({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="field-group"
      className={cn(
        // casa: older registry spacing and `[&>…]` selectors; resync needs a browser check
        'group/field-group @container/field-group flex w-full flex-col gap-7 data-[slot=checkbox-group]:gap-3 [&>[data-slot=field-group]]:gap-4',
        className,
      )}
      {...props}
    />
  )
}

const fieldVariants = cva(
  // casa: older registry spacing and `[&>…]` selectors; resync needs a browser check
  'group/field flex w-full gap-3 data-[invalid=true]:text-destructive',
  {
    variants: {
      orientation: {
        vertical: ['flex-col [&>*]:w-full [&>.sr-only]:w-auto'],
        horizontal: [
          'flex-row items-center',
          '[&>[data-slot=field-label]]:flex-auto',
          'has-[>[data-slot=field-content]]:items-start has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px',
        ],
        responsive: [
          'flex-col [&>*]:w-full [&>.sr-only]:w-auto @md/field-group:flex-row @md/field-group:items-center @md/field-group:[&>*]:w-auto',
          '@md/field-group:[&>[data-slot=field-label]]:flex-auto',
          '@md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px',
        ],
      },
    },
    defaultVariants: {
      orientation: 'vertical',
    },
  },
)

// The Field `data-invalid` reaches the controls (Input, Textarea,
// SelectTrigger, ComboboxInput) as `aria-invalid`, without each field repeating it.
// casa: the Field's invalid state reaches the controls as `aria-invalid`
const FieldInvalidContext = createContext(false)

function useFieldInvalid(): boolean {
  return use(FieldInvalidContext)
}

function Field({
  className,
  orientation = 'vertical',
  ...props
  // casa: Merge instead of & for the props, with a typed `data-invalid`
}: Merge<
  Merge<React.ComponentProps<'div'>, VariantProps<typeof fieldVariants>>,
  { readonly 'data-invalid'?: boolean | 'true' | 'false' }
>): React.JSX.Element {
  const invalid =
    props['data-invalid'] === true || props['data-invalid'] === 'true'
  return (
    // casa: publishes the invalid state for Input, Textarea, SelectTrigger and Combobox
    <FieldInvalidContext value={invalid}>
      <div
        role="group"
        data-slot="field"
        data-orientation={orientation}
        className={cn(fieldVariants({ orientation }), className)}
        {...props}
      />
    </FieldInvalidContext>
  )
}

function FieldContent({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="field-content"
      className={cn(
        // casa: older registry spacing (`gap-1.5`); resync needs a browser check
        'group/field-content flex flex-1 flex-col gap-1.5 leading-snug',
        className,
      )}
      {...props}
    />
  )
}

function FieldLabel({
  className,
  ...props
}: React.ComponentProps<typeof Label>): React.JSX.Element {
  return (
    // eslint-disable-next-line jsx-a11y/label-has-associated-control -- the primitive: `htmlFor` or the wrapped control arrive through props
    <Label
      data-slot="field-label"
      className={cn(
        // casa: older registry choice-card classes (`p-4`, `rounded-md`); resync needs a browser check
        'group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50',
        'has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border [&>*]:data-[slot=field]:p-4',
        'has-data-checked:bg-primary/5 has-data-checked:border-primary dark:has-data-checked:bg-primary/10',
        'has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-muted/50',
        'has-[>[data-slot=field]]:has-[:focus-visible]:border-ring has-[>[data-slot=field]]:has-[:focus-visible]:ring-3 has-[>[data-slot=field]]:has-[:focus-visible]:ring-ring/50',
        className,
      )}
      {...props}
    />
  )
}

// casa: FieldRequiredMark: the one required mark of the app, read by screen readers
/**
 * The required field mark, unique in the app: the asterisk is visual only
 * (`aria-hidden`), and the screen reader hears "(obrigatório)" along with the label.
 * It goes inside `FieldLabel`, after the text. A composite control (Select,
 * Combobox, checklist) still needs `aria-required`: the name does not tell the
 * screen reader the field is required the way the attribute does.
 */
function FieldRequiredMark({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      data-slot="field-required-mark"
      className={cn('text-destructive', className)}
      {...props}
    >
      <span aria-hidden="true">*</span>
      <span className="sr-only"> {m.kit_field_required()}</span>
    </span>
  )
}

function FieldTitle({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="field-label"
      className={cn(
        // casa: older registry title classes (`leading-snug`); resync needs a browser check
        'flex w-fit items-center gap-2 text-sm leading-snug font-medium group-data-[disabled=true]/field:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

function FieldDescription({
  className,
  ...props
}: React.ComponentProps<'p'>): React.JSX.Element {
  return (
    <p
      data-slot="field-description"
      className={cn(
        // casa: `[data-orientation=horizontal]`: the theme has no `data-horizontal` variant
        'text-muted-foreground text-sm leading-normal font-normal group-has-[[data-orientation=horizontal]]/field:text-balance',
        'last:mt-0 nth-last-2:-mt-1 [[data-variant=legend]+&]:-mt-1.5',
        '[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4',
        className,
      )}
      {...props}
    />
  )
}

// casa: `children` comes from the div props; the registry repeats it
function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        'relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2',
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="bg-background text-muted-foreground relative mx-auto block w-fit px-2"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  )
}

function FieldError({
  className,
  children,
  errors,
  ...props
  // casa: Merge instead of & for the props; `errors` may also be plain strings
}: Merge<
  React.ComponentProps<'div'>,
  { readonly errors?: ReadonlyArray<string | { message?: string } | undefined> }
>): React.JSX.Element | null {
  // casa: a plain function instead of `useMemo` (the React Compiler memoizes)
  function computeContent(): React.ReactNode {
    if (children) {
      return children
    }

    if (!errors?.length) {
      return null
    }

    // casa: reads a string or a `{ message }` error
    const getErrorMessage = (
      error: string | { message?: string } | undefined,
    ): string | undefined => {
      // casa: no ternary (typescript.md §13)
      if (typeof error === 'string') return error
      return error?.message
    }

    const uniqueErrors = [
      ...new Map(
        errors.map((error) => [getErrorMessage(error), error]),
      ).values(),
    ]

    if (uniqueErrors.length === 1) {
      return getErrorMessage(uniqueErrors[0])
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueErrors.map((error, index) => {
          const msg = getErrorMessage(error)
          return msg && <li key={index}>{msg}</li>
        })}
      </ul>
    )
  }
  const content = computeContent()

  if (!content) {
    return null
  }

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn('text-destructive text-sm font-normal', className)}
      {...props}
    >
      {content}
    </div>
  )
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
  FieldRequiredMark,
  useFieldInvalid,
}
