import { zodResolver } from '@hookform/resolvers/zod'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useSettingUpdateMutation } from '#/integrations/tanstack-query/mutations/setting'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { numberFieldText, numberFieldValue } from '#/lib/br-number'
import { AUDIT_LOG_ACTIONS_DEFAULT } from '#/lib/constant'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import {
  AI_LLM_PROVIDERS,
  LOCALES,
  TEMPLATE_DEFAULT_ID,
} from '@lowcodejs/shared'
import type {
  AdministratorSettingShowResponse,
  AdministratorSettingUpdatePayload,
} from '@lowcodejs/shared'

import type {
  SettingUpdateFormValues,
  SettingsCardId,
} from './settings-constants'
import {
  REPOSITORY_DEFAULT_URL,
  SETTING_FORM_FIELDS,
  SettingUpdateFormValidator,
  TEMPLATE_INHERIT,
} from './settings-constants'
import type { SettingsEditContextValue } from './settings-editable-card'
import { SettingsEditProvider } from './settings-editable-card'
import { SettingsFields } from './settings-fields'
import { StorageMigrationCard } from './storage-migration-card'

function stringOrNull(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  return trimmed
}

/** The adjustment select: "from the template" and empty become `null`, which clears the adjustment. */
function adjustmentOrNull(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed === TEMPLATE_INHERIT) return null
  return trimmed
}

function secretOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  if (trimmed) return trimmed
  return undefined
}

/** S3 field: only travels with the S3 driver, and empty becomes the `fallback`. */
function s3Text(
  isS3: boolean,
  value: string | undefined,
  fallback?: string,
): string | undefined {
  if (!isS3) return undefined
  return value?.trim() || fallback
}

/**
 * Builds the form initial values from the Setting.
 *
 * A credential always comes in empty: `GET /setting` does not return the value, only the
 * `SECRETS_CONFIGURED` boolean. A blank field means "did not touch", and the
 * backend keeps what is saved.
 */
function buildSettingFormValues(
  data: AdministratorSettingShowResponse,
): SettingUpdateFormValues {
  return {
    SYSTEM_NAME: data.SYSTEM_NAME || 'LowCodeJs',
    SYSTEM_DESCRIPTION:
      data.SYSTEM_DESCRIPTION || m.layout_page_head_default_description(),
    LOCALE: data.LOCALE,
    STORAGE_DRIVER: data.STORAGE_DRIVER || 'local',
    STORAGE_ENDPOINT: data.STORAGE_ENDPOINT || '',
    STORAGE_REGION: data.STORAGE_REGION || 'us-east-1',
    STORAGE_BUCKET: data.STORAGE_BUCKET || '',
    STORAGE_ACCESS_KEY: '',
    STORAGE_SECRET_KEY: '',
    LOGO_SMALL_URL: data.LOGO_SMALL_URL,
    LOGO_LARGE_URL: data.LOGO_LARGE_URL,
    LOGO_SMALL_DARK_URL: data.LOGO_SMALL_DARK_URL ?? null,
    LOGO_LARGE_DARK_URL: data.LOGO_LARGE_DARK_URL ?? null,
    LOGIN_BACKGROUND_URL: data.LOGIN_BACKGROUND_URL ?? null,
    FILE_UPLOAD_MAX_SIZE: String(data.FILE_UPLOAD_MAX_SIZE),
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: String(
      data.FILE_UPLOAD_MAX_FILES_PER_UPLOAD,
    ),
    FILE_UPLOAD_ACCEPTED: data.FILE_UPLOAD_ACCEPTED.join(';'),
    PAGINATION_PER_PAGE: String(data.PAGINATION_PER_PAGE),
    MODEL_CLONE_TABLES: data.MODEL_CLONE_TABLES.flatMap((t) => t._id),
    EMAIL_PROVIDER_HOST: data.EMAIL_PROVIDER_HOST ?? '',
    EMAIL_PROVIDER_PORT: numberFieldText(data.EMAIL_PROVIDER_PORT ?? null),
    EMAIL_PROVIDER_USER: data.EMAIL_PROVIDER_USER ?? '',
    EMAIL_PROVIDER_PASSWORD: '',
    EMAIL_PROVIDER_FROM: data.EMAIL_PROVIDER_FROM ?? '',
    OPENAI_API_KEY: '',
    AI_ASSISTANT_ENABLED: data.AI_ASSISTANT_ENABLED ?? false,
    CHAT_HISTORY_ENABLED: data.CHAT_HISTORY_ENABLED ?? false,
    AUDIT_LOG_ACTIONS: data.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT,
    MCP_SERVER_URL: data.MCP_SERVER_URL || '',
    MCP_SERVER_TOKEN: '',
    MCP_LOWCODE_API_URL: data.MCP_LOWCODE_API_URL || '',
    OPENAI_MODEL: data.LLM_MODEL || data.OPENAI_MODEL || 'gpt-4.1-nano',
    AI_LLM_PROVIDER: data.AI_LLM_PROVIDER || 'openai',
    LLM_API_KEY: '',
    LLM_MODEL: data.LLM_MODEL || data.OPENAI_MODEL || 'gpt-4.1-nano',
    LLM_BASE_URL: data.LLM_BASE_URL || 'http://127.0.0.1:11434/v1',
    REPOSITORY_ENABLED: data.REPOSITORY_ENABLED ?? true,
    REPOSITORY_URL: data.REPOSITORY_URL || REPOSITORY_DEFAULT_URL,
    REPOSITORY_CATALOG_PUBLISHED: data.REPOSITORY_CATALOG_PUBLISHED ?? false,
    GOOGLE_DRIVE_ENABLED: data.GOOGLE_DRIVE_ENABLED ?? false,
    GOOGLE_CLIENT_ID: data.GOOGLE_CLIENT_ID ?? '',
    GOOGLE_API_KEY: data.GOOGLE_API_KEY ?? '',
    GOOGLE_APP_ID: data.GOOGLE_APP_ID ?? '',
    TEMPLATE: data.TEMPLATE || TEMPLATE_DEFAULT_ID,
    TEMPLATE_PRIMARY_COLOR: data.TEMPLATE_PRIMARY_COLOR ?? '',
    TEMPLATE_RADIUS: data.TEMPLATE_RADIUS ?? TEMPLATE_INHERIT,
    TEMPLATE_FONT_SANS: data.TEMPLATE_FONT_SANS ?? TEMPLATE_INHERIT,
    logoSmallFile: [],
    logoLargeFile: [],
    logoSmallDarkFile: [],
    logoLargeDarkFile: [],
    loginBackgroundFile: [],
  }
}

export function SettingsDetail(): React.JSX.Element {
  const { data } = useSuspenseQuery(settingQueryOptions())

  return (
    <PageShell data-testid="settings-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderTitle>
            {m.settings_detail_system_settings()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="overflow-hidden">
        <StorageMigrationCard />
        <UploadingProvider>
          <SettingUpdateContent data={data} />
        </UploadingProvider>
      </PageShellContent>
    </PageShell>
  )
}

/**
 * The `PUT /setting` payload from the whole form. The endpoint asks for the
 * full document; since only one card edits at a time and the form is reloaded
 * from the Setting when opening the edit, what does not belong to the card goes with the saved value
 * (an empty credential becomes `undefined`, which the backend reads as "keep").
 */
function buildSettingPayload(
  value: SettingUpdateFormValues,
): AdministratorSettingUpdatePayload {
  const isS3 = value.STORAGE_DRIVER === 's3'
  const provider = value.AI_LLM_PROVIDER?.trim() || 'openai'

  // Legacy field, OpenAI only: another provider's key does not go in it.
  let openAiKey: string | undefined
  if (provider === 'openai') openAiKey = secretOrUndefined(value.LLM_API_KEY)

  // The base URL only applies to Ollama; on the other providers it is erased.
  let llmBaseUrl: string | null = null
  if (value.AI_LLM_PROVIDER === 'ollama') {
    llmBaseUrl = value.LLM_BASE_URL?.trim() || null
  }

  return {
    SYSTEM_NAME: value.SYSTEM_NAME.trim(),
    SYSTEM_DESCRIPTION: value.SYSTEM_DESCRIPTION.trim(),
    // The form holds text; the contract takes only a known locale and provider.
    LOCALE: LOCALES.find((locale) => locale === value.LOCALE.trim()),
    STORAGE_DRIVER: value.STORAGE_DRIVER,
    STORAGE_ENDPOINT: s3Text(isS3, value.STORAGE_ENDPOINT),
    STORAGE_REGION: s3Text(isS3, value.STORAGE_REGION, 'us-east-1'),
    STORAGE_BUCKET: s3Text(isS3, value.STORAGE_BUCKET),
    STORAGE_ACCESS_KEY: s3Text(isS3, value.STORAGE_ACCESS_KEY),
    STORAGE_SECRET_KEY: s3Text(isS3, value.STORAGE_SECRET_KEY),
    LOGO_SMALL_URL: value.LOGO_SMALL_URL ?? undefined,
    LOGO_LARGE_URL: value.LOGO_LARGE_URL ?? undefined,
    LOGO_SMALL_DARK_URL: value.LOGO_SMALL_DARK_URL ?? undefined,
    LOGO_LARGE_DARK_URL: value.LOGO_LARGE_DARK_URL ?? undefined,
    LOGIN_BACKGROUND_URL: value.LOGIN_BACKGROUND_URL ?? undefined,
    FILE_UPLOAD_MAX_SIZE: Number(value.FILE_UPLOAD_MAX_SIZE),
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: Number(
      value.FILE_UPLOAD_MAX_FILES_PER_UPLOAD,
    ),
    FILE_UPLOAD_ACCEPTED: value.FILE_UPLOAD_ACCEPTED.split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(';'),
    PAGINATION_PER_PAGE: Number(value.PAGINATION_PER_PAGE),
    MODEL_CLONE_TABLES: value.MODEL_CLONE_TABLES,
    EMAIL_PROVIDER_HOST: stringOrNull(value.EMAIL_PROVIDER_HOST),
    EMAIL_PROVIDER_PORT: numberFieldValue(value.EMAIL_PROVIDER_PORT),
    EMAIL_PROVIDER_USER: stringOrNull(value.EMAIL_PROVIDER_USER),
    EMAIL_PROVIDER_PASSWORD: secretOrUndefined(value.EMAIL_PROVIDER_PASSWORD),
    EMAIL_PROVIDER_FROM: stringOrNull(value.EMAIL_PROVIDER_FROM),
    OPENAI_API_KEY: openAiKey,
    AI_ASSISTANT_ENABLED: value.AI_ASSISTANT_ENABLED,
    CHAT_HISTORY_ENABLED: value.CHAT_HISTORY_ENABLED,
    AUDIT_LOG_ACTIONS: value.AUDIT_LOG_ACTIONS,
    MCP_SERVER_URL: value.MCP_SERVER_URL?.trim() || null,
    MCP_SERVER_TOKEN: secretOrUndefined(value.MCP_SERVER_TOKEN),
    MCP_LOWCODE_API_URL: value.MCP_LOWCODE_API_URL?.trim() || null,
    OPENAI_MODEL: value.LLM_MODEL?.trim() || 'gpt-4.1-nano',
    AI_LLM_PROVIDER: AI_LLM_PROVIDERS.find((item) => item === provider),
    LLM_API_KEY: secretOrUndefined(value.LLM_API_KEY),
    LLM_MODEL: value.LLM_MODEL?.trim() || 'gpt-4.1-nano',
    LLM_BASE_URL: llmBaseUrl,
    REPOSITORY_ENABLED: value.REPOSITORY_ENABLED,
    REPOSITORY_URL: value.REPOSITORY_URL?.trim() || REPOSITORY_DEFAULT_URL,
    // Sends the saved value for whoever does not see the switch: the backend only rejects (403)
    // when the value changes.
    REPOSITORY_CATALOG_PUBLISHED: value.REPOSITORY_CATALOG_PUBLISHED,
    GOOGLE_DRIVE_ENABLED: value.GOOGLE_DRIVE_ENABLED,
    GOOGLE_CLIENT_ID: value.GOOGLE_CLIENT_ID?.trim() || null,
    GOOGLE_API_KEY: value.GOOGLE_API_KEY?.trim() || null,
    GOOGLE_APP_ID: value.GOOGLE_APP_ID?.trim() || null,
    TEMPLATE: value.TEMPLATE.trim() || TEMPLATE_DEFAULT_ID,
    TEMPLATE_PRIMARY_COLOR: adjustmentOrNull(value.TEMPLATE_PRIMARY_COLOR),
    TEMPLATE_RADIUS: adjustmentOrNull(value.TEMPLATE_RADIUS),
    TEMPLATE_FONT_SANS: adjustmentOrNull(value.TEMPLATE_FONT_SANS),
  }
}

function SettingUpdateContent({
  data,
}: {
  readonly data: AdministratorSettingShowResponse
}): React.JSX.Element {
  const isUploading = useIsUploading()
  const router = useRouter()
  const [editing, setEditing] = React.useState<SettingsCardId | null>(null)

  const form = useForm<SettingUpdateFormValues>({
    resolver: zodResolver(SettingUpdateFormValidator, {
      error: messages.error,
    }),
    defaultValues: buildSettingFormValues(data),
    mode: 'onTouched',
  })

  const update = useSettingUpdateMutation({
    async onSuccess(updated, _variables, _onMutateResult, { client }) {
      // The storage update changes the driver, so the migration state goes too.
      await invalidateResources(client, [['settings'], ['storageMigration']])
      toast.success(m.settings_detail_settings_updated(), {
        description:
          m.settings_detail_system_settings_were_updated_successfully(),
      })

      form.reset(buildSettingFormValues(updated))
      setEditing(null)

      // The root loader (system name in `<title>`, Assistant button) has
      // `staleTime: Infinity` and does not read the Query cache: only `invalidate`
      // refetches it without F5.
      void router.invalidate()
    },
    onError(error, variables) {
      applyHTTPErrorToForm({
        form,
        error,
        fields: SETTING_FORM_FIELDS,
        context: m.feedback_detail_error_updating_settings(),
        onRetry: () => update.mutate(variables),
      })
    },
  })

  const isPending = update.status === 'pending'
  // `isPending` is the render's value, and `saveCard` awaits the validation
  // before `mutate`: a double click ran both clicks through that gap and sent
  // two PUTs. The ref closes it from the first click to the mutation's end.
  const savingRef = React.useRef(false)

  const value: SettingsEditContextValue = {
    form,
    settingData: data,
    editing,
    isPending,
    isUploading,
    startEdit(id) {
      // The form goes back to the saved value on open: the card starts from the current Setting, and
      // the other cards' fields go in the payload unchanged.
      form.reset(buildSettingFormValues(data))
      setEditing(id)
    },
    cancelEdit() {
      form.reset(buildSettingFormValues(data))
      setEditing(null)
    },
    async saveCard(fields) {
      if (isPending || savingRef.current) return
      savingRef.current = true
      // Validates only the card: an error on a field of another card, hidden in
      // read mode, must not block this one's Salvar.
      const isValid = await form.trigger([...fields])
      if (!isValid) {
        savingRef.current = false
        return
      }
      update.mutate(buildSettingPayload(form.getValues()), {
        onSettled() {
          savingRef.current = false
        },
      })
    },
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-auto">
      <SettingsEditProvider value={value}>
        <SettingsFields settingData={data} />
      </SettingsEditProvider>
    </div>
  )
}
