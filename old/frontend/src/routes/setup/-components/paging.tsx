import { FileTextIcon } from '@phosphor-icons/react'
import React from 'react'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { FieldSelect } from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useSetupSubmitPagingMutation } from '#/integrations/tanstack-query/mutations/setting'
import { guardSubmit } from '#/lib/form-errors'
import { PER_PAGE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { SetupStepSubmitPagingValidator } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type PagingValues = Infer<typeof SetupStepSubmitPagingValidator>

export function SetupPagingPage(): React.JSX.Element {
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitPagingValidator,
    defaults: { PAGINATION_PER_PAGE: 20 },
    fields: ['PAGINATION_PER_PAGE'],
    mutation: useSetupSubmitPagingMutation,
    error: m.setup_paging_error(),
    payload: (values: PagingValues) => ({
      PAGINATION_PER_PAGE: values.PAGINATION_PER_PAGE,
    }),
  })

  return (
    <SetupStepCard
      icon={FileTextIcon}
      title={m.setup_paging_pagination()}
      description={m.setup_paging_configure_default_number_items_per()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="PAGINATION_PER_PAGE"
          control={form.control}
        >
          <FieldSelect
            slot="setup-per-page"
            label={m.common_items_per_page()}
            description={m.setup_paging_default_number_records_shown_per()}
            placeholder={m.setup_paging_select()}
            items={PER_PAGE_OPTIONS}
            valueType="number"
            triggerClassName="w-full max-w-xs"
          />
        </AppField>

        <AuthSubmitButton isPending={isPending}>
          {m.common_save_and_continue()}
        </AuthSubmitButton>
      </FieldGroup>
    </SetupStepCard>
  )
}
