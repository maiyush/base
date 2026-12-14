import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShellHeader,
} from '#/components/common/page-shell'

import { useFormShellContext } from './form-shell-context'

export type FormShellHeaderProps = React.ComponentProps<typeof PageShellHeader>

/**
 * The fixed form header: the identification block on the left and, on the
 * right, the actions the screen wants (edit, restore, delete).
 */
export function FormShellHeader({
  children,
  ...props
}: FormShellHeaderProps): React.JSX.Element {
  return (
    <PageShellHeader
      data-slot="form-shell-header"
      {...props}
    >
      {children}
    </PageShellHeader>
  )
}

export type FormShellTitleProps = React.ComponentProps<typeof PageHeader>

/**
 * The identification block: the back arrow, already bound to the context, and the
 * title coming from the children.
 *
 * Back lives here and not on the screen because the destination is the same `backTo` the
 * discard uses — leaving it as a prop would make the two halves diverge.
 */
export function FormShellTitle({
  children,
  ...props
}: FormShellTitleProps): React.JSX.Element {
  const { onBack } = useFormShellContext('FormShellTitle')

  return (
    <PageHeader {...props}>
      <PageHeaderBack onClick={onBack} />
      <PageHeaderTitle>{children}</PageHeaderTitle>
    </PageHeader>
  )
}
