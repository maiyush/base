import { EnvelopeIcon } from '@phosphor-icons/react'

import { FieldText } from './field-text'

type FieldEmailProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function FieldEmail(props: FieldEmailProps): React.JSX.Element {
  return (
    <FieldText
      type="email"
      slot="field-email"
      icon={<EnvelopeIcon />}
      {...props}
    />
  )
}
