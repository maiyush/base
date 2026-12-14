import { PencilSimpleIcon } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import React from 'react'
import type { UseFormReturn } from 'react-hook-form'

import { DisabledReason } from '#/components/common/disabled-reason'
import { SubmitButton } from '#/components/common/submit-button'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { useRequiredContext } from '#/hooks/use-required-context'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { AdministratorSettingShowResponse } from '@lowcodejs/shared'

import { SETTINGS_CARD_FIELDS } from './settings-constants'
import type {
  SettingFormField,
  SettingUpdateFormValues,
  SettingsCardId,
  SettingsCardProps,
} from './settings-constants'

/**
 * What the settings screen cards share: the single form, the
 * card in edit mode and the edit, cancel and save actions.
 *
 * One card edits at a time. Opening the edit reloads the form from the Setting, so
 * the other cards' fields keep the saved value and the full payload
 * `PUT /setting` asks for goes out right without merging anything by hand.
 */
export type SettingsEditContextValue = {
  readonly form: UseFormReturn<SettingUpdateFormValues>
  readonly settingData: AdministratorSettingShowResponse
  readonly editing: SettingsCardId | null
  readonly isPending: boolean
  readonly isUploading: boolean
  readonly startEdit: (id: SettingsCardId) => void
  readonly cancelEdit: () => void
  readonly saveCard: (fields: ReadonlyArray<SettingFormField>) => Promise<void>
}

const SettingsEditContext =
  React.createContext<SettingsEditContextValue | null>(null)

export const SettingsEditProvider = SettingsEditContext.Provider

function useSettingsEdit(): SettingsEditContextValue {
  return useRequiredContext(
    SettingsEditContext,
    'SettingsEditableCard',
    'SettingsEditProvider',
  )
}

type SettingsEditableCardProps = {
  readonly id: SettingsCardId
  /** Card name, for the accessible label of the buttons and the form. */
  readonly title: string
  /** The card read mode; `action` is the "Editar". */
  readonly view: (action: React.ReactNode) => React.ReactNode
  /** The edit card; `footer` comes in the props, with Salvar and Cancelar. */
  readonly edit: (props: SettingsCardProps) => React.ReactNode
}

/**
 * A card with its own read and edit modes: "Editar" in the header and, while editing,
 * Salvar and Cancelar in its footer. Salvar validates and submits only from the
 * card fields (`SETTINGS_CARD_FIELDS`); Cancelar takes the form back to what
 * is saved.
 */
export function SettingsEditableCard({
  id,
  title,
  view,
  edit,
}: SettingsEditableCardProps): React.JSX.Element {
  const context = useSettingsEdit()
  const isEditing = context.editing === id
  const editRef = React.useRef<HTMLButtonElement>(null)
  const wasEditing = React.useRef(isEditing)

  // When leaving edit mode (saved or canceled) focus goes back to "Editar", not to
  // `body`: the button that had focus went away with the form.
  React.useEffect(() => {
    if (wasEditing.current && !isEditing) editRef.current?.focus()
    wasEditing.current = isEditing
  }, [isEditing])

  if (!isEditing) {
    const isOtherEditing = context.editing !== null
    let reason: string | null = null
    if (isOtherEditing) reason = m.settings_editable_card_other_editing()

    return (
      <>
        {view(
          <DisabledReason reason={reason}>
            <Button
              ref={editRef}
              type="button"
              variant="outline"
              size="sm"
              disabled={isOtherEditing}
              aria-label={m.settings_editable_card_edit({ title })}
              data-testid={`settings-${id}-edit-btn`}
              onClick={() => context.startEdit(id)}
            >
              <PencilSimpleIcon data-icon="inline-start" />
              {m.common_edit()}
            </Button>
          </DisabledReason>,
        )}
      </>
    )
  }

  return (
    <SettingsEditingCard
      id={id}
      title={title}
      edit={edit}
    />
  )
}

function SettingsEditingCard({
  id,
  title,
  edit,
}: Omit<SettingsEditableCardProps, 'view'>): React.JSX.Element {
  const context = useSettingsEdit()
  const formRef = React.useRef<HTMLFormElement>(null)

  // Opening the edit moves focus to the card first field.
  React.useEffect(() => {
    formRef.current
      ?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([type="file"]):not(:disabled), textarea:not(:disabled), button[role="combobox"]:not(:disabled), [role="switch"], [role="checkbox"]',
      )
      ?.focus()
  }, [])

  const footer = (
    <CardFooter className="justify-end gap-2 border-t">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={context.isPending}
        data-testid={`settings-${id}-cancel-btn`}
        onClick={context.cancelEdit}
      >
        {m.common_cancel()}
      </Button>
      <SubmitButton
        size="sm"
        pending={context.isPending}
        disabled={context.isUploading}
        data-testid={`settings-${id}-save-btn`}
      >
        {m.common_save()}
      </SubmitButton>
    </CardFooter>
  )

  async function onSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault()
    await context.saveCard(SETTINGS_CARD_FIELDS[id])
  }

  return (
    <form
      ref={formRef}
      noValidate
      aria-label={m.settings_editable_card_edit({ title })}
      data-testid={`settings-${id}-form`}
      onSubmit={detached(onSubmit)}
    >
      {edit({
        form: context.form,
        isDisabled: context.isPending,
        settingData: context.settingData,
        footer,
      })}
    </form>
  )
}

/**
 * The settings screen card: title with icon, description, the "Editar"
 * in the corner (`action`, read mode only) and the Salvar/Cancelar footer (`footer`,
 * edit mode only). It was the same header hand-written in the 25 read
 * and edit cards.
 */
export function SettingsCard({
  icon: TitleIcon,
  title,
  description,
  action,
  footer,
  contentClassName,
  children,
}: {
  readonly icon: Icon
  readonly title: string
  readonly description: string
  readonly action?: React.ReactNode
  readonly footer?: React.ReactNode
  readonly contentClassName?: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TitleIcon className="size-5" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
      {footer}
    </Card>
  )
}
