import { ClockCounterClockwiseIcon } from '@phosphor-icons/react'
import React from 'react'

import { SwitchCard } from '#/components/common/switch-card'
import { FieldLegend, FieldSet } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { AUDIT_TOGGLEABLE_ACTIONS } from '#/lib/entity'
import type { AuditToggleableAction } from '#/lib/entity'
import { LOGGER_ACTION_LABEL } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'

/** One switch per toggleable action over the list of recorded actions. */
function FieldAuditActions({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const { field } =
    useFieldValidation<Array<AuditToggleableAction>>('FieldAuditActions')
  return (
    <FieldSet>
      <FieldLegend
        variant="label"
        className="sr-only"
      >
        {m.settings_card_audit_log_recorded_actions()}
      </FieldLegend>
      <div className="grid gap-3 sm:grid-cols-2">
        {AUDIT_TOGGLEABLE_ACTIONS.map((action) => (
          <SwitchCard
            key={action}
            id={`${field.name}-${action}`}
            data-testid={`settings-audit-action-${action}`}
            title={LOGGER_ACTION_LABEL[action]()}
            checked={field.value.includes(action)}
            disabled={disabled}
            onCheckedChange={(checked) => {
              let value = field.value.filter((item) => item !== action)
              if (checked) value = [...field.value, action]
              field.onChange(value)
            }}
          />
        ))}
      </div>
    </FieldSet>
  )
}

export function AuditLogCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={ClockCounterClockwiseIcon}
      title={m.settings_card_audit_log_action_history()}
      description={m.settings_card_audit_log_choose_which_user_actions_recorded()}
      footer={footer}
    >
      <AppField
        name="AUDIT_LOG_ACTIONS"
        control={form.control}
      >
        <FieldAuditActions disabled={isDisabled} />
      </AppField>
    </SettingsCard>
  )
}
