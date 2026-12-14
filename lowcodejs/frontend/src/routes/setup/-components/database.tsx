import { DatabaseIcon, WarningIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import React from 'react'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { useSetupSubmitDatabaseMutation } from '#/integrations/tanstack-query/mutations/setting'
import { setupStatusQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { guardSubmit } from '#/lib/form-errors'
import { DATA_DRIVER_LABELS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import { SetupStepSubmitDatabaseValidator } from '@lowcodejs/shared'
import type { DataDriver, Infer } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type DatabaseValues = Infer<typeof SetupStepSubmitDatabaseValidator>

type DriverOption = {
  readonly value: DataDriver
  readonly description: string
  /** Why the option is unavailable; `null` when it is available. */
  readonly unavailable: string | null
}

export function SetupDatabasePage(): React.JSX.Element {
  const { data: status } = useSuspenseQuery(setupStatusQueryOptions())
  const available = status.availableDataDrivers ?? ['mongo']

  let postgresUnavailable: string | null =
    m.setup_database_postgres_unavailable()
  if (available.includes('postgres')) postgresUnavailable = null

  const options: ReadonlyArray<DriverOption> = [
    {
      value: 'mongo',
      description: m.setup_database_mongo_description(),
      unavailable: null,
    },
    {
      value: 'postgres',
      description: m.setup_database_postgres_description(),
      unavailable: postgresUnavailable,
    },
  ]

  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitDatabaseValidator,
    defaults: { DATA_DRIVER: 'mongo' },
    fields: ['DATA_DRIVER'],
    mutation: useSetupSubmitDatabaseMutation,
    error: m.setup_database_error(),
    payload: (values: DatabaseValues) => values,
  })

  return (
    <SetupStepCard
      icon={DatabaseIcon}
      title={m.setup_database_database()}
      description={m.setup_database_choose_where_data_tables_created()}
      onSubmit={guardSubmit(onSubmit)}
      formClassName="flex flex-col gap-4"
    >
      {/* Design system RadioGroup: arrows, roving tabindex and
              aria-checked come from the primitive, with no hand-written keyboard. The whole
              card is the option FieldLabel (shadcn choice card). */}
      <AppField
        name="DATA_DRIVER"
        control={form.control}
      >
        <FieldDataDriver options={options} />
      </AppField>

      <Alert variant="warning">
        <WarningIcon />
        <AlertTitle>{m.setup_database_choice_final()}</AlertTitle>
        <AlertDescription>
          {m.setup_database_database_data_tables_cannot_changed()}
        </AlertDescription>
      </Alert>

      <AuthSubmitButton isPending={isPending}>
        {m.common_save_and_continue()}
      </AuthSubmitButton>
    </SetupStepCard>
  )
}

/** The data driver choice: one card per driver, the unavailable one locked. */
function FieldDataDriver({
  options,
}: {
  readonly options: ReadonlyArray<DriverOption>
}): React.JSX.Element {
  const { field } = useFieldValidation<DataDriver>('FieldDataDriver')
  return (
    <RadioGroup
      aria-label={m.setup_database_data_tables_database()}
      className="gap-3"
      value={field.value}
      onValueChange={(next) => {
        // The Base UI value arrives untyped: only an option passes.
        const option = options.find((entry) => entry.value === next)
        if (option && option.unavailable === null) {
          field.onChange(option.value)
        }
      }}
    >
      {options.map((option) => {
        const disabled = option.unavailable !== null
        const itemId = `setup-data-driver-${option.value}-item`
        const descriptionId = `setup-data-driver-${option.value}-description`
        return (
          <FieldLabel
            key={option.value}
            htmlFor={itemId}
            data-testid={`setup-data-driver-${option.value}-card`}
          >
            <Field
              orientation="horizontal"
              data-disabled={disabled}
            >
              <RadioGroupItem
                id={itemId}
                value={option.value}
                disabled={disabled}
                aria-describedby={descriptionId}
                data-testid={`setup-data-driver-${option.value}`}
                className="mt-0.5"
              />
              <FieldContent>
                <FieldTitle>
                  {DATA_DRIVER_LABELS[option.value]}
                  {disabled && (
                    <Badge variant="secondary">{m.common_unavailable()}</Badge>
                  )}
                </FieldTitle>
                <FieldDescription
                  id={descriptionId}
                  className="flex flex-col gap-1 text-pretty"
                >
                  <span>{option.description}</span>
                  {disabled && <span>{option.unavailable}</span>}
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldLabel>
        )
      })}
    </RadioGroup>
  )
}
