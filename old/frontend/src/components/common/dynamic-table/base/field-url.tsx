import { LinkIcon } from '@phosphor-icons/react'

import { FieldText } from './field-text'

type FieldUrlProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function FieldUrl(props: FieldUrlProps): React.JSX.Element {
  return (
    <FieldText
      type="url"
      slot="field-url"
      icon={<LinkIcon />}
      {...props}
    />
  )
}
