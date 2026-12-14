import React from 'react'

import { PageShellContent } from '#/components/common/page-shell'
import { cn } from '#/lib/cn'
import { guardSubmit } from '#/lib/form-errors'
import type { Merge } from '@lowcodejs/shared'

import { useFormShellContext } from './form-shell-context'

export type FormShellFormProps = Merge<
  React.ComponentProps<'form'>,
  {
    readonly children: React.ReactNode
  }
>

/**
 * The real `<form>`. The `id` comes from the context: it is what the footer save
 * button reaches through the `form=` attribute.
 *
 * A piece separate from `FormShellContent` because not every screen wants the content
 * frame around it: some already are the scrolling area itself.
 */
export function FormShellForm({
  children,
  className,
  onSubmit,
  ...props
}: FormShellFormProps): React.JSX.Element {
  const { formId } = useFormShellContext('FormShellForm')

  // One submit at a time and no loose promise: double click on Salvar sent
  // two POSTs, and the `mutateAsync` rejection escaped `handleSubmit`.
  let guardedSubmit: typeof onSubmit
  if (onSubmit) guardedSubmit = guardSubmit(onSubmit)

  return (
    <form
      data-slot="form-shell-form"
      id={formId}
      className={cn('flex-1 flex flex-col', className)}
      onSubmit={guardedSubmit}
      // Whoever validates is the resolver: without this an invalid `type="url"`/`email`
      // blocked the submit with the browser bubble, and the form message
      // under the field never showed.
      noValidate
      {...props}
    >
      {children}
    </form>
  )
}

export type FormShellContentProps = FormShellFormProps

/**
 * The scrolling content, with the `<form>` inside. The common case.
 *
 * The form has a width cap (`max-w-3xl`): stretched over the whole screen, a name
 * field at 1280px ended up 1000px wide and the eye lost the line.
 */
export function FormShellContent({
  children,
  className,
  ...props
}: FormShellContentProps): React.JSX.Element {
  return (
    <PageShellContent>
      <FormShellForm
        className={cn('w-full max-w-3xl', className)}
        {...props}
      >
        {children}
      </FormShellForm>
    </PageShellContent>
  )
}
