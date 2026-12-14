import { RobotIcon } from '@phosphor-icons/react'
import React from 'react'
import { useWatch } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  FieldSelect,
  FieldText,
} from '#/components/common/dynamic-table'
import {
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  AI_LLM_PROVIDER_OPTIONS,
  LLM_MODEL_OPTIONS,
  isAiLlmProvider,
  providerRequiresApiKey,
  providerShowsBaseUrl,
  toAiLlmProvider,
} from '#/lib/ai-llm-providers'
import { AI_LLM_PROVIDER } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { secretPlaceholder } from './settings-constants'
import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsTextField } from './settings-text-field'

export function AiAssistantCard({
  form,
  isDisabled,
  settingData,
  footer,
}: SettingsCardProps): React.JSX.Element {
  const configured = settingData?.SECRETS_CONFIGURED
  const providerRaw = useWatch({
    control: form.control,
    name: 'AI_LLM_PROVIDER',
  })
  // providerRaw comes from the form state (string); narrows it to the enum.
  const provider = toAiLlmProvider(providerRaw)
  const needsKey = providerRequiresApiKey(provider)
  const needsBaseUrl = providerShowsBaseUrl(provider)
  const providerMeta = AI_LLM_PROVIDER_OPTIONS.find((o) => o.value === provider)
  const modelOptions = LLM_MODEL_OPTIONS[provider] ?? []
  const useFreeTextModel =
    provider === AI_LLM_PROVIDER.OPENROUTER ||
    provider === AI_LLM_PROVIDER.OLLAMA
  let modelPlaceholder = 'openai/gpt-4o-mini'
  if (provider === AI_LLM_PROVIDER.OLLAMA) modelPlaceholder = 'llama3.2'

  return (
    <SettingsCard
      icon={RobotIcon}
      title={m.settings_card_ai_assistant_ai_assistant()}
      description={m.settings_card_ai_assistant_configure_artificial_intelligence_assistant()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <FieldSet className="gap-4">
          <FieldLegend variant="label">
            {m.settings_card_ai_assistant_availability()}
          </FieldLegend>
          <FieldGroup className="gap-4">
            <AppField
              name="AI_ASSISTANT_ENABLED"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.settings_card_ai_assistant_enable_ai_assistant()}
                description={m.settings_card_ai_assistant_turns_artificial_intelligence_chat_platform()}
                disabled={isDisabled}
              />
            </AppField>

            <AppField
              name="CHAT_HISTORY_ENABLED"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.settings_card_ai_assistant_save_chat_history()}
                description={m.settings_card_ai_assistant_keeps_messages_across_page_reloads()}
                disabled={isDisabled}
              />
            </AppField>
          </FieldGroup>
        </FieldSet>
        <FieldSet className="gap-4">
          <FieldLegend variant="label">
            {m.settings_card_ai_assistant_provider_model()}
          </FieldLegend>
          <FieldGroup className="gap-4">
            <AppField
              name="AI_LLM_PROVIDER"
              control={form.control}
            >
              <FieldSelect
                slot="settings-llm-provider"
                testId="settings-llm-provider-select"
                label={m.settings_card_ai_assistant_ai_provider()}
                description={m.settings_card_ai_assistant_language_service_used_assistant_chat()}
                placeholder={m.settings_card_ai_assistant_select_provider()}
                items={AI_LLM_PROVIDER_OPTIONS}
                disabled={isDisabled}
                onValueChange={(value) => {
                  // The Select returns a string; only switches the model when the value is a
                  // known provider.
                  if (!isAiLlmProvider(value)) return
                  const models = LLM_MODEL_OPTIONS[value]
                  if (models[0]) {
                    form.setValue('LLM_MODEL', models[0].value)
                  }
                }}
              />
            </AppField>

            {providerMeta && (
              <FieldDescription className="-mt-2">
                {providerMeta.description}
              </FieldDescription>
            )}

            {needsKey && (
              <SettingsTextField
                control={form.control}
                name="LLM_API_KEY"
                label={m.settings_card_ai_assistant_api_key()}
                description={
                  <>
                    {m.settings_card_ai_assistant_key_selected_provider({
                      label: providerMeta?.label ?? '',
                    })}
                  </>
                }
                placeholder={secretPlaceholder(
                  configured?.LLM_API_KEY,
                  m.settings_card_ai_assistant_api_key_placeholder(),
                )}
                testId="settings-llm-api-key-input"
                disabled={isDisabled}
                toggleLabel={m.settings_card_ai_assistant_show_hide_key()}
                toggleTestId="settings-llm-api-key-toggle-btn"
              />
            )}

            {needsBaseUrl && (
              <SettingsTextField
                control={form.control}
                name="LLM_BASE_URL"
                label={m.settings_card_ai_assistant_ollama_base_url()}
                description={m.settings_card_ai_assistant_openai_compatible_endpoint_ollama_e()}
                placeholder="http://127.0.0.1:11434/v1"
                testId="settings-llm-base-url-input"
                disabled={isDisabled}
                type="url"
              />
            )}

            <AppField
              name="LLM_MODEL"
              control={form.control}
            >
              {useFreeTextModel && (
                <FieldText
                  slot="settings-llm-model"
                  testId="settings-llm-model-input"
                  label={m.settings_card_ai_assistant_template()}
                  description={m.settings_card_ai_assistant_model_identifier_selected_provider()}
                  placeholder={modelPlaceholder}
                  disabled={isDisabled}
                />
              )}
              {!useFreeTextModel && (
                <FieldSelect
                  slot="settings-llm-model"
                  testId="settings-llm-model-select"
                  label={m.settings_card_ai_assistant_template()}
                  description={m.settings_card_ai_assistant_model_identifier_selected_provider()}
                  placeholder={m.settings_card_ai_assistant_select_model()}
                  items={modelOptions}
                  disabled={isDisabled}
                />
              )}
            </AppField>
          </FieldGroup>
        </FieldSet>
        <FieldSet className="gap-4">
          <FieldLegend variant="label">
            {m.settings_card_ai_assistant_mcp_server()}
          </FieldLegend>
          <FieldGroup className="gap-4">
            <SettingsTextField
              control={form.control}
              name="MCP_SERVER_URL"
              label={m.settings_card_ai_assistant_mcp_server_url()}
              description={m.settings_card_ai_assistant_address_mcp_server_ai_assistant()}
              placeholder="http://localhost:3001/mcp"
              testId="settings-mcp-server-url-input"
              disabled={isDisabled}
              type="url"
            />

            <SettingsTextField
              control={form.control}
              name="MCP_LOWCODE_API_URL"
              label={m.settings_card_ai_assistant_api_url_mcp()}
              description={
                <>
                  {m.settings_card_ai_assistant_sent_mcp_server_header()}{' '}
                  <code>X-Lowcode-Api-Url</code>
                  {m.settings_card_ai_assistant_leave_empty_use_servers_default()}
                  <code>APP_SERVER_URL</code>).
                </>
              }
              placeholder="https://api.seudominio.com"
              testId="settings-mcp-lowcode-api-url-input"
              disabled={isDisabled}
              type="url"
            />

            <SettingsTextField
              control={form.control}
              name="MCP_SERVER_TOKEN"
              label={m.settings_card_ai_assistant_mcp_token_optional()}
              description={
                <>
                  {m.settings_card_ai_assistant_sent()}{' '}
                  <code>Authorization: Bearer ...</code>
                </>
              }
              placeholder={secretPlaceholder(
                configured?.MCP_SERVER_TOKEN,
                'seu-token-secreto',
              )}
              testId="settings-mcp-token-input"
              disabled={isDisabled}
              toggleLabel={m.settings_card_ai_assistant_show_hide_token()}
            />
          </FieldGroup>
        </FieldSet>
      </FieldGroup>
    </SettingsCard>
  )
}
