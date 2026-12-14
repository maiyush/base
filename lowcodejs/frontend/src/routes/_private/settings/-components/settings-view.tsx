import {
  ClockCounterClockwiseIcon,
  DatabaseIcon,
  EnvelopeIcon,
  FileTextIcon,
  GoogleDriveLogoIcon,
  HardDriveIcon,
  ImageIcon,
  PaletteIcon,
  RobotIcon,
  StorefrontIcon,
  TextTIcon,
  TranslateIcon,
  UploadIcon,
} from '@phosphor-icons/react'
import type React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Picture } from '#/components/common/picture'
import { Badge } from '#/components/ui/badge'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useActiveWorkspace } from '#/hooks/use-workspace-slug'
import { getLlmProviderLabel } from '#/lib/ai-llm-providers'
import { formatFileSize } from '#/lib/br-number'
import { cn } from '#/lib/cn'
import { AUDIT_LOG_ACTIONS_DEFAULT } from '#/lib/constant'
import { AUDIT_TOGGLEABLE_ACTIONS } from '#/lib/entity'
import { LOCALE_OPTIONS, LOGGER_ACTION_LABEL, optionLabel } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import { TEMPLATE_DEFAULT_ID } from '@lowcodejs/shared'
import type {
  AdministratorSettingShowResponse,
  SettingSecretField,
} from '@lowcodejs/shared'

import { canPublishRepositoryCatalog } from './settings-constants'
import { SettingsCard } from './settings-editable-card'

/**
 * The read mode of each settings screen card, one component per card.
 *
 * `action` is the card "Editar", in the header corner; whoever decides whether it
 * shows is `SettingsEditableCard`.
 */
export type SettingViewProps = {
  readonly data: AdministratorSettingShowResponse
  readonly action: React.ReactNode
}

/** A credential does not come in `GET /setting`: only whether it is saved. */
function secretStatus(isConfigured: boolean): string {
  if (isConfigured) return '••••••••'
  return m.settings_view_not_configured()
}

function EnabledBadge({
  enabled,
  offVariant = 'secondary',
}: {
  readonly enabled: boolean
  readonly offVariant?: 'secondary' | 'destructive'
}): React.JSX.Element {
  if (enabled)
    return <Badge variant="default">{m.settings_view_enabled()}</Badge>
  return <Badge variant={offVariant}>{m.settings_view_disabled()}</Badge>
}

// `GET /setting` does not return the credential value, only which ones are saved.
// Whoever lacks MANAGE_SETTINGS does not even get the map.
const NO_SECRET_CONFIGURED = {
  STORAGE_ACCESS_KEY: false,
  STORAGE_SECRET_KEY: false,
  EMAIL_PROVIDER_PASSWORD: false,
  MCP_SERVER_TOKEN: false,
  LLM_API_KEY: false,
  OPENAI_API_KEY: false,
} as const satisfies Record<SettingSecretField, boolean>

export function SystemNameView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={TextTIcon}
      title={m.settings_view_system_name_2()}
      description={m.settings_view_name_shown_platform_title()}
      action={action}
    >
      <DescriptionList className="gap-3 [&_dd]:text-muted-foreground">
        <DescriptionItem label={m.settings_view_system_name()}>
          {data.SYSTEM_NAME || 'LowCodeJs'}
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_system_description()}>
          {data.SYSTEM_DESCRIPTION || m.settings_view_official_platform()}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function LanguageView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={TranslateIcon}
      title={m.settings_view_system_language()}
      description={m.settings_view_default_language_setting_application()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.settings_view_default_language()}>
          {optionLabel(LOCALE_OPTIONS, data.LOCALE)}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function PagingView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={FileTextIcon}
      title={m.settings_view_pagination()}
      description={m.settings_view_system_pagination_options()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.common_items_per_page()}>
          {data.PAGINATION_PER_PAGE}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function CloneTemplateView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={DatabaseIcon}
      title={m.settings_view_table_templates()}
      description={m.settings_view_tables_allowed_template_cloning()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.settings_view_selected_tables()}>
          {data.MODEL_CLONE_TABLES.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-1">
              {data.MODEL_CLONE_TABLES.map((table) => (
                <Badge
                  key={table._id}
                  variant="secondary"
                >
                  {table.name}
                </Badge>
              ))}
            </div>
          )}
          {data.MODEL_CLONE_TABLES.length === 0 &&
            m.settings_view_not_configured()}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function LogosView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={ImageIcon}
      title={m.settings_view_system_logos()}
      description={m.settings_view_logos_shown_system()}
      action={action}
      contentClassName="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{m.settings_view_light_theme()}</p>
        <DescriptionList className="md:grid-cols-2 [&_dt]:font-normal [&_dt]:text-muted-foreground">
          <DescriptionItem label={m.settings_view_small_logo()}>
            <LogoPreview
              src={data.LOGO_SMALL_URL}
              alt={m.settings_view_small_logo_2()}
              tone="light"
              size="small"
            />
          </DescriptionItem>
          <DescriptionItem label={m.settings_view_large_logo()}>
            <LogoPreview
              src={data.LOGO_LARGE_URL}
              alt={m.settings_view_large_logo_2()}
              tone="light"
              size="large"
            />
          </DescriptionItem>
        </DescriptionList>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{m.settings_view_dark_theme()}</p>
        <DescriptionList className="md:grid-cols-2 [&_dt]:font-normal [&_dt]:text-muted-foreground">
          <DescriptionItem label={m.settings_view_small_logo()}>
            <LogoPreview
              src={data.LOGO_SMALL_DARK_URL}
              alt={m.settings_view_small_logo_dark_mode()}
              tone="dark"
              size="small"
            />
          </DescriptionItem>
          <DescriptionItem label={m.settings_view_large_logo()}>
            <LogoPreview
              src={data.LOGO_LARGE_DARK_URL}
              alt={m.settings_view_large_logo_dark_mode()}
              tone="dark"
              size="large"
            />
          </DescriptionItem>
        </DescriptionList>
      </div>
    </SettingsCard>
  )
}

export function LoginBackgroundView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={ImageIcon}
      title={m.settings_view_sign_background_image()}
      description={m.settings_view_image_shown_illustrative_half_sign()}
      action={action}
    >
      {data.LOGIN_BACKGROUND_URL && (
        <Picture
          src={data.LOGIN_BACKGROUND_URL}
          alt={m.settings_view_current_sign_background_image()}
          width={640}
          height={160}
          position="fold"
          className="h-40 w-full object-cover border rounded"
        />
      )}
      {!data.LOGIN_BACKGROUND_URL && (
        <p className="text-sm text-muted-foreground">
          {m.settings_view_not_configured()}
        </p>
      )}
    </SettingsCard>
  )
}

export function TemplateView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={PaletteIcon}
      title={m.settings_template_title()}
      description={m.settings_template_description()}
      action={action}
    >
      <DescriptionList className="sm:grid-cols-2">
        <DescriptionItem label={m.settings_template_active()}>
          {data.TEMPLATE || TEMPLATE_DEFAULT_ID}
        </DescriptionItem>
        <DescriptionItem label={m.settings_template_primary_color()}>
          {data.TEMPLATE_PRIMARY_COLOR || m.settings_template_from_template()}
        </DescriptionItem>
        <DescriptionItem label={m.settings_template_radius()}>
          {data.TEMPLATE_RADIUS || m.settings_template_from_template()}
        </DescriptionItem>
        <DescriptionItem label={m.settings_template_font()}>
          {data.TEMPLATE_FONT_SANS || m.settings_template_from_template()}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

/**
 * The template holds for the whole installation (decision #66): inside a
 * workspace the edit card does not show, and this one says where to change it
 * instead of vanishing.
 */
export function TemplateInstanceNotice(): React.JSX.Element {
  return (
    <SettingsCard
      icon={PaletteIcon}
      title={m.settings_template_title()}
      description={m.settings_template_description()}
    >
      <p
        data-testid="settings-template-instance-notice"
        className="text-sm text-muted-foreground"
      >
        {m.settings_template_instance_notice()}
      </p>
    </SettingsCard>
  )
}

export function StorageView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  const configured = data.SECRETS_CONFIGURED ?? NO_SECRET_CONFIGURED
  return (
    <SettingsCard
      icon={HardDriveIcon}
      title={m.settings_view_storage()}
      description={m.settings_view_file_storage_driver_setting()}
      action={action}
    >
      <DescriptionList className="md:grid-cols-2 [&_dd]:text-muted-foreground">
        <DescriptionItem
          label={m.settings_view_driver()}
          className="md:col-span-2"
        >
          {data.STORAGE_DRIVER === 's3' && <Badge variant="default">S3</Badge>}
          {data.STORAGE_DRIVER !== 's3' && (
            <Badge variant="secondary">{m.settings_view_local()}</Badge>
          )}
        </DescriptionItem>
        {data.STORAGE_DRIVER === 's3' && (
          <>
            <DescriptionItem label={m.settings_view_endpoint()}>
              {data.STORAGE_ENDPOINT || m.settings_view_not_configured()}
            </DescriptionItem>
            <DescriptionItem label={m.settings_view_region()}>
              {data.STORAGE_REGION || 'us-east-1'}
            </DescriptionItem>
            <DescriptionItem
              label={m.settings_view_bucket()}
              className="md:col-span-2"
            >
              {data.STORAGE_BUCKET || m.settings_view_not_configured()}
            </DescriptionItem>
            <DescriptionItem
              label={m.settings_view_credentials()}
              className="md:col-span-2"
            >
              <span className="font-mono">
                {secretStatus(configured.STORAGE_ACCESS_KEY)}
              </span>
            </DescriptionItem>
          </>
        )}
      </DescriptionList>
    </SettingsCard>
  )
}

export function UploadView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={UploadIcon}
      title={m.settings_view_upload_settings()}
      description={m.settings_view_file_upload_storage_options()}
      action={action}
    >
      <DescriptionList className="md:grid-cols-2 [&_dd]:text-muted-foreground">
        <DescriptionItem label={m.settings_view_maximum_file_size()}>
          {formatFileSize(data.FILE_UPLOAD_MAX_SIZE)}
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_maximum_files_per_upload()}>
          {data.FILE_UPLOAD_MAX_FILES_PER_UPLOAD}
        </DescriptionItem>
        <DescriptionItem
          label={m.settings_view_accepted_file_types()}
          className="md:col-span-2"
        >
          {data.FILE_UPLOAD_ACCEPTED.join('; ')}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function AiAssistantView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  const configured = data.SECRETS_CONFIGURED ?? NO_SECRET_CONFIGURED
  return (
    <SettingsCard
      icon={RobotIcon}
      title={m.settings_view_ai_assistant()}
      description={m.settings_view_artificial_intelligence_assistant_settings()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.common_status()}>
          <EnabledBadge
            enabled={data.AI_ASSISTANT_ENABLED}
            offVariant="destructive"
          />
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_chat_history()}>
          <EnabledBadge enabled={data.CHAT_HISTORY_ENABLED} />
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_ai_provider()}>
          {getLlmProviderLabel(data.AI_LLM_PROVIDER || 'openai')}
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_api_key()}>
          <span className="font-mono">
            {secretStatus(configured.LLM_API_KEY)}
          </span>
        </DescriptionItem>
        {data.AI_LLM_PROVIDER === 'ollama' && (
          <DescriptionItem label={m.settings_view_base_url_ollama()}>
            <span className="font-mono">
              {data.LLM_BASE_URL || m.settings_view_not_configured()}
            </span>
          </DescriptionItem>
        )}
        <DescriptionItem label={m.settings_view_mcp_server_url()}>
          <span className="font-mono">
            {data.MCP_SERVER_URL || m.settings_view_not_configured()}
          </span>
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_api_url_mcp_header()}>
          <span className="font-mono">
            {data.MCP_LOWCODE_API_URL ||
              m.settings_view_server_default_app_server_url()}
          </span>
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_mcp_token()}>
          <span className="font-mono">
            {secretStatus(configured.MCP_SERVER_TOKEN)}
          </span>
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_template()}>
          <span className="font-mono">
            {data.LLM_MODEL || data.OPENAI_MODEL || 'gpt-4.1-nano'}
          </span>
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function RepositoryView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  const { master } = usePlaneAccess()
  const workspace = useActiveWorkspace()

  return (
    <SettingsCard
      icon={StorefrontIcon}
      title={m.settings_view_apps_repository()}
      description={m.settings_view_where_ready_install_apps_come()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.common_status()}>
          <EnabledBadge
            enabled={data.REPOSITORY_ENABLED}
            offVariant="destructive"
          />
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_address()}>
          <span className="font-mono break-all">
            {data.REPOSITORY_URL || m.settings_view_not_configured()}
          </span>
        </DescriptionItem>
        {canPublishRepositoryCatalog(master, workspace) && (
          <DescriptionItem label={m.settings_view_catalog_published()}>
            <EnabledBadge
              enabled={data.REPOSITORY_CATALOG_PUBLISHED ?? false}
            />
          </DescriptionItem>
        )}
      </DescriptionList>
    </SettingsCard>
  )
}

export function GoogleDriveView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={GoogleDriveLogoIcon}
      title={m.settings_view_google_drive()}
      description={m.settings_view_google_drive_description()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.common_status()}>
          <EnabledBadge enabled={data.GOOGLE_DRIVE_ENABLED ?? false} />
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_google_client_id()}>
          <span className="font-mono break-all">
            {data.GOOGLE_CLIENT_ID || m.settings_view_not_configured()}
          </span>
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_google_api_key()}>
          <span className="font-mono break-all">
            {data.GOOGLE_API_KEY || m.settings_view_not_configured()}
          </span>
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_google_app_id()}>
          <span className="font-mono break-all">
            {data.GOOGLE_APP_ID || m.settings_view_not_configured()}
          </span>
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function EmailView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  const configured = data.SECRETS_CONFIGURED ?? NO_SECRET_CONFIGURED
  return (
    <SettingsCard
      icon={EnvelopeIcon}
      title={m.settings_view_email_server()}
      description={m.settings_view_smtp_server_used_send_emails()}
      action={action}
    >
      <DescriptionList className="md:grid-cols-2 [&_dd]:text-muted-foreground">
        <DescriptionItem label={m.settings_view_smtp_server()}>
          {data.EMAIL_PROVIDER_HOST || m.settings_view_not_configured()}
        </DescriptionItem>
        <DescriptionItem label={m.settings_view_smtp_port()}>
          {data.EMAIL_PROVIDER_PORT ?? m.settings_view_not_configured()}
        </DescriptionItem>
        <DescriptionItem
          label={m.settings_view_email_user()}
          className="md:col-span-2"
        >
          {data.EMAIL_PROVIDER_USER || m.settings_view_not_configured()}
        </DescriptionItem>
        <DescriptionItem
          label={m.settings_view_email_password()}
          className="md:col-span-2"
        >
          {secretStatus(configured.EMAIL_PROVIDER_PASSWORD)}
        </DescriptionItem>
        <DescriptionItem
          label={m.settings_view_sender_mail()}
          className="md:col-span-2"
        >
          {data.EMAIL_PROVIDER_FROM || m.settings_view_not_configured()}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}

export function AuditLogView({
  data,
  action,
}: SettingViewProps): React.JSX.Element {
  const auditActions = data.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT
  return (
    <SettingsCard
      icon={ClockCounterClockwiseIcon}
      title={m.settings_view_action_history()}
      description={m.settings_view_actions_recorded_shown_history()}
      action={action}
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        {AUDIT_TOGGLEABLE_ACTIONS.map((auditAction) => (
          <DescriptionItem
            key={auditAction}
            label={LOGGER_ACTION_LABEL[auditAction]()}
          >
            <EnabledBadge enabled={auditActions.includes(auditAction)} />
          </DescriptionItem>
        ))}
      </DescriptionList>
    </SettingsCard>
  )
}

type LogoTone = 'light' | 'dark'
type LogoSize = 'small' | 'large'

// The checkerboard shows the file transparency; the tone follows the theme the
// logo was made for, not the theme of the screen showing it.
const TONE_CLASS: Record<LogoTone, string> = {
  light: 'bg-checker-light',
  dark: 'bg-checker-dark',
}

const SIZE_CLASS: Record<LogoSize, string> = {
  small: 'h-12',
  large: 'h-16',
}

type LogoPreviewProps = {
  readonly src: string | null | undefined
  readonly alt: string
  readonly tone: LogoTone
  readonly size: LogoSize
  readonly className?: string
}

/** The preview of a settings logo, or "Não configurado" without a file. */
export function LogoPreview({
  src,
  alt,
  tone,
  size,
  className,
}: LogoPreviewProps): React.JSX.Element {
  if (!src) {
    return (
      <p className="text-sm text-muted-foreground">
        {m.settings_view_not_configured()}
      </p>
    )
  }

  return (
    <div
      data-slot="logo-preview"
      className={cn(
        'inline-flex rounded-md border p-2',
        TONE_CLASS[tone],
        className,
      )}
    >
      <Picture
        src={src}
        alt={alt}
        width={256}
        height={64}
        position="fold"
        className={cn('w-auto max-w-full object-contain', SIZE_CLASS[size])}
      />
    </div>
  )
}
