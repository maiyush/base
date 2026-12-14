import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { Switch } from '#/components/ui/switch'
import type { Merge } from '@lowcodejs/shared'

export type SwitchCardProps = Merge<
  Omit<React.ComponentProps<typeof Switch>, 'title'>,
  {
    /** Goes to the switch input and is the `htmlFor` of the whole card. */
    readonly id: string
    readonly title: React.ReactNode
    readonly description?: React.ReactNode
    /** Goes to the card (the `<label>`), not to the switch. */
    readonly className?: string
  }
>

/**
 * The on/off switch of the screens: the shadcn Field "choice card". The whole
 * card is the `<label>` (clicking anywhere toggles), the title and the
 * description sit on the left and the switch on the right.
 *
 * No "Ativo"/"Inativo" text beside it: the switch itself already tells the
 * state, and the four variations that existed (S3, AI Assistant, Change
 * password, Status) each wrote the pair in a different way.
 */
export function SwitchCard({
  id,
  title,
  description,
  className,
  ...props
}: SwitchCardProps): React.JSX.Element {
  return (
    <FieldLabel
      data-slot="switch-card"
      htmlFor={id}
      className={className}
    >
      <Field
        orientation="horizontal"
        data-disabled={props.disabled}
      >
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          {description && <FieldDescription>{description}</FieldDescription>}
        </FieldContent>
        <Switch
          id={id}
          {...props}
        />
      </Field>
    </FieldLabel>
  )
}
