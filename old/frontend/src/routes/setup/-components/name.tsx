import { StackIcon, TextTIcon, TranslateIcon } from '@phosphor-icons/react'
import { useRouter } from '@tanstack/react-router'
import React, { useState } from 'react'
import { useWatch } from 'react-hook-form'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { FieldSelect, FieldText } from '#/components/common/dynamic-table'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useSetupSubmitNameMutation } from '#/integrations/tanstack-query/mutations/setting'
import { slugify } from '#/lib/field-slug'
import { guardSubmit } from '#/lib/form-errors'
import { LOCALE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { SetupStepSubmitNameValidator } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

/** Default workspace slug, only for the preview; whoever decides is the backend. */
const FALLBACK_SLUG = 'padrao'

/**
 * Mirrors the backend `SlugService.normalize`. It is a preview, not a contract: the slug
 * that counts is the one `POST /setup/name` returns, already disambiguated against the
 * existing workspaces.
 */
function previewSlug(value: string): string {
  const slug = slugify(value)

  return slug || FALLBACK_SLUG
}

type NameValues = Infer<typeof SetupStepSubmitNameValidator>

const NAME_DEFAULTS: NameValues = {
  SYSTEM_NAME: '',
  LOCALE: 'pt-br',
  WORKSPACE_NAME: '',
}

export function SetupNamePage(): React.JSX.Element {
  const router = useRouter()
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitNameValidator,
    defaults: NAME_DEFAULTS,
    fields: ['SYSTEM_NAME', 'LOCALE', 'WORKSPACE_NAME'],
    mutation: useSetupSubmitNameMutation,
    error: m.setup_name_error(),
    payload: (values: NameValues) => values,
    // The name goes to the `<title>` through the root loader, which has `staleTime:
    // Infinity` and does not read the Query cache: only `invalidate` refetches it without F5
    // (the same Configuracoes does on save). After the navigation, so the
    // next step already loads with the new name.
    afterSuccess: () => {
      void router.invalidate()
    },
  })
  // While the operator does not touch the workspace name, it follows the
  // system one, which is the common case. On edit, the two detach. UI state,
  // not a field: what travels is the form `WORKSPACE_NAME`.
  const [workspaceNameTouched, setWorkspaceNameTouched] = useState(false)
  const workspaceName = useWatch({
    control: form.control,
    name: 'WORKSPACE_NAME',
  })

  return (
    <SetupStepCard
      icon={TextTIcon}
      title={m.setup_name_system_identity()}
      description={m.setup_name_configure_default_name_language_platform()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="SYSTEM_NAME"
          control={form.control}
        >
          <FieldText
            slot="setup-system-name"
            label={m.setup_name_system_name()}
            description={m.setup_name_shown_platform_title_header()}
            placeholder={m.setup_name_my_platform()}
            icon={<TextTIcon />}
            required
            onChangeTransform={(value) => {
              if (!workspaceNameTouched) form.setValue('WORKSPACE_NAME', value)
              return value
            }}
          />
        </AppField>

        <Alert variant="info">
          <StackIcon />
          <AlertTitle>
            {m.setup_name_installation_become_default_environment()}
          </AlertTitle>
          <AlertDescription>
            {m.setup_name_everything_exists_today_tables_menus()}
          </AlertDescription>
        </Alert>

        <AppField
          name="WORKSPACE_NAME"
          control={form.control}
        >
          <FieldText
            slot="setup-workspace-name"
            label={m.setup_name_default_environment_name()}
            description={
              <>
                {m.setup_name_how_environment_appears_selector_environments()}{' '}
                <code className="font-mono">
                  /w/{previewSlug(workspaceName ?? '')}
                </code>
              </>
            }
            placeholder={m.setup_name_my_platform()}
            icon={<StackIcon />}
            onChangeTransform={(value) => {
              setWorkspaceNameTouched(true)
              return value
            }}
          />
        </AppField>

        <AppField
          name="LOCALE"
          control={form.control}
        >
          <FieldSelect
            slot="setup-locale"
            label={m.setup_name_language()}
            description={m.setup_name_default_language_application()}
            placeholder={m.setup_name_select_language()}
            items={LOCALE_OPTIONS}
            icon={<TranslateIcon className="text-muted-foreground" />}
          />
        </AppField>

        <AuthSubmitButton isPending={isPending}>
          {m.common_save_and_continue()}
        </AuthSubmitButton>
      </FieldGroup>
    </SetupStepCard>
  )
}
