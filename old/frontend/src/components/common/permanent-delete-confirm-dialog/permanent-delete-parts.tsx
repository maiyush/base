import { ArrowsClockwiseIcon, WarningIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { Field, FieldLabel } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

import { usePermanentDeleteContext } from './permanent-delete-context'

export function PermanentDeleteHeader(
  props: React.ComponentProps<typeof AlertDialogHeader>,
): React.JSX.Element {
  return (
    <AlertDialogHeader
      data-slot="permanent-delete-header"
      {...props}
    />
  )
}

/** The title names the record: "Excluir o grupo Editores permanentemente". */
export function PermanentDeleteTitle(
  props: React.ComponentProps<typeof AlertDialogTitle>,
): React.JSX.Element {
  return (
    <AlertDialogTitle
      data-slot="permanent-delete-title"
      {...props}
    />
  )
}

export function PermanentDeleteDescription(
  props: React.ComponentProps<typeof AlertDialogDescription>,
): React.JSX.Element {
  return (
    <AlertDialogDescription
      data-slot="permanent-delete-description"
      {...props}
    />
  )
}

/**
 * The red warning, with the count of what goes away.
 *
 * The count comes from context and not from a prop: the screen declares it, at
 * the top, and this part shows it; repeating it here would be the same number
 * written twice in the same call site.
 */
export function PermanentDeleteWarning({
  className,
  ...rest
}: React.ComponentProps<'div'>): React.JSX.Element {
  const { itemsCount } = usePermanentDeleteContext('PermanentDeleteWarning')

  return (
    <Alert
      variant="destructive"
      data-slot="permanent-delete-warning"
      className={cn('border-destructive/30 bg-destructive/10', className)}
      {...rest}
    >
      <WarningIcon />
      <AlertTitle>
        {m.kit_permanent_delete_parts_action_cannot_undone()}
      </AlertTitle>
      {itemsCount > 0 && (
        <AlertDescription>
          {m.kit_permanent_delete_items_will_be_deleted({ count: itemsCount })}
        </AlertDescription>
      )}
    </Alert>
  )
}

/**
 * The sum that must be answered before confirming.
 *
 * It is not anti-bot; the sum is trivial on purpose. What it prevents is the
 * distracted click: permanent deletion has no trash behind it.
 */
export function PermanentDeleteChallenge({
  className,
  ...rest
}: React.ComponentProps<'div'>): React.JSX.Element {
  const { question, answer, onAnswerChange, onRegenerate, isPending } =
    usePermanentDeleteContext('PermanentDeleteChallenge')

  // The context keeps the answer as text (the captcha's `trim` + `Number`);
  // the number field speaks `number | null`, so it converts here at the edge.
  let numericAnswer: number | null = null
  if (answer.trim() !== '') numericAnswer = Number(answer)

  return (
    <Field
      data-slot="permanent-delete-challenge"
      className={cn('gap-2', className)}
      {...rest}
    >
      <FieldLabel htmlFor="permanent-delete-captcha">
        {m.kit_permanent_delete_parts_confirm_answer({ question })}
      </FieldLabel>
      <div className="flex gap-2 items-center">
        <NumberField
          id="permanent-delete-captcha"
          value={numericAnswer}
          onValueChange={(value) =>
            onAnswerChange((value !== null && String(value)) || '')
          }
          disabled={isPending}
        >
          <NumberFieldInput
            inputMode="numeric"
            autoComplete="off"
            placeholder={m.kit_permanent_delete_parts_type_answer()}
          />
        </NumberField>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onRegenerate}
          disabled={isPending}
          aria-label={m.kit_permanent_delete_parts_generate_new_question()}
          title={m.kit_permanent_delete_parts_generate_new_question()}
        >
          <ArrowsClockwiseIcon />
        </Button>
      </div>
    </Field>
  )
}

export function PermanentDeleteFooter({
  className,
  ...rest
}: React.ComponentProps<typeof AlertDialogFooter>): React.JSX.Element {
  return (
    <AlertDialogFooter
      data-slot="permanent-delete-footer"
      className={className}
      {...rest}
    />
  )
}

/**
 * The exit. **Never takes `disabled`**: it is the button `close()` clicks, and
 * Base UI ignores a click on a disabled button. See the note in `confirm-dialog`.
 */
export function PermanentDeleteCancel({
  children = m.common_cancel(),
  ...rest
}: React.ComponentProps<typeof AlertDialogCancel>): React.JSX.Element {
  const { closeRef } = usePermanentDeleteContext('PermanentDeleteCancel')

  return (
    <AlertDialogCancel
      data-slot="permanent-delete-cancel"
      data-testid="permanent-delete-cancel"
      ref={closeRef}
      {...rest}
    >
      {children}
    </AlertDialogCancel>
  )
}

/** Only enabled with the sum answered correctly. */
export function PermanentDeleteConfirm({
  children,
  ...rest
}: React.ComponentProps<typeof AlertDialogAction>): React.JSX.Element {
  const { confirm, isCaptchaValid, isPending } = usePermanentDeleteContext(
    'PermanentDeleteConfirm',
  )

  return (
    <AlertDialogAction
      data-slot="permanent-delete-confirm"
      data-testid="permanent-delete-confirm"
      type="button"
      variant="destructive"
      disabled={!isCaptchaValid || isPending}
      onClick={confirm}
      {...rest}
    >
      {isPending && <Spinner data-icon="inline-start" />}
      <span>{children}</span>
    </AlertDialogAction>
  )
}
