import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import {
  type DataDriver,
  BUILTIN_TABLE_TEMPLATE_IDS,
  SETTING_SECRET_FIELDS,
  TEMPLATE_DEFAULT_ID,
} from '@lowcodejs/shared'
import type {
  Setting as SettingRecord,
  SettingPatch,
  SettingSecretField,
  SetupStep,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  DataDriverChoiceError,
  SettingConfigureError,
  SettingMasterOnlyError,
  SetupStepError,
} from './setting.errors'

/** The addresses that carry a stored secret (see `secretToResend`). */
export type SettingEndpointKey =
  'STORAGE_ENDPOINT' | 'EMAIL_PROVIDER_HOST' | 'MCP_SERVER_URL' | 'LLM_BASE_URL'

/** The secrets a patch may bring, as the form sends them. */
export type SettingSecretPatch = Partial<
  Record<SettingSecretField, string | null | undefined>
>

/**
 * The wizard state a step writes on the installation document: the next step,
 * and the end of the wizard when there is none.
 */
export type SetupProgress = {
  readonly SETUP_CURRENT_STEP: SetupStep | null
  readonly SETUP_COMPLETED?: true
}

/** Whether a choice of the data-table database changed what was stored. */
export type DataDriverChoice = 'chosen' | 'kept'

/**
 * The keys only the installation MASTER changes, by area, in the order the
 * refusal is told:
 * - storage: the switch of storage is a file migration; with
 *   `MANAGE_SETTINGS` the driver pointed at one's own bucket and the next
 *   uploads went there. The region stays out: the form sends `us-east-1` by
 *   default, and alone it diverts nothing;
 * - MCP API: the trusted MCP server sends each chat user's session token
 *   there, so a workspace admin collected the tokens of whoever opened the
 *   chat, MASTER included;
 * - catalog: publishing it opens an anonymous route with the URL of each
 *   package, a decision of the central installation (F7-08);
 * - template: the CSS of a template reaches every visitor of the platform, the
 *   login included.
 */
const MASTER_ONLY_KEYS = [
  {
    code: 'SETTING_STORAGE_MASTER_ONLY',
    keys: [
      'STORAGE_DRIVER',
      'STORAGE_ENDPOINT',
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ],
  },
  { code: 'SETTING_MCP_API_MASTER_ONLY', keys: ['MCP_LOWCODE_API_URL'] },
  {
    code: 'SETTING_CATALOG_MASTER_ONLY',
    keys: ['REPOSITORY_CATALOG_PUBLISHED'],
  },
  {
    code: 'SETTING_TEMPLATE_MASTER_ONLY',
    keys: [
      'TEMPLATE',
      'TEMPLATE_PRIMARY_COLOR',
      'TEMPLATE_RADIUS',
      'TEMPLATE_FONT_SANS',
    ],
  },
] as const satisfies ReadonlyArray<{
  readonly code: SettingMasterOnlyError['code']
  readonly keys: ReadonlyArray<keyof SettingRecord>
}>

/** A key only the MASTER changes; every one is scalar. */
type SettingMasterOnlyKey = (typeof MASTER_ONLY_KEYS)[number]['keys'][number]

/**
 * A Setting document: the configuration of the installation (`workspace:
 * null`, which also holds the Setup Wizard state and the migration markers)
 * or of one workspace. The rules that protect it live here; persistence is
 * the `SettingRepository`, and the secrets at rest are sealed and opened by
 * the `SettingService`.
 */
export class Setting {
  /** The wizard order: each step and the one after it. */
  private static readonly NEXT_STEP = {
    admin: 'name',
    name: 'database',
    database: 'storage',
    storage: 'logos',
    logos: 'upload',
    upload: 'paging',
    paging: 'email',
    email: null,
  } as const satisfies Record<SetupStep, SetupStep | null>

  /**
   * Keys that never reach a workspace document nor an edit: installation
   * state. `DATA_` is the data-table database, chosen once by the wizard and
   * immutable afterwards (decision #7).
   */
  private static readonly INSTANCE_ONLY_PREFIXES = [
    'SETUP_',
    'MIGRATION_',
    'DATA_',
  ] as const

  /**
   * The theme of the platform: written on the installation document only,
   * edited there, and never copied into a workspace one (decision #66).
   */
  private static readonly INSTALLATION_THEME_PREFIX = 'TEMPLATE'

  private static readonly THEME_KEYS = [
    'TEMPLATE',
    'TEMPLATE_PRIMARY_COLOR',
    'TEMPLATE_RADIUS',
    'TEMPLATE_FONT_SANS',
  ] as const satisfies ReadonlyArray<keyof SettingRecord>

  /**
   * What each storage driver needs to work. Total over the driver: a new
   * value in the enum breaks the compilation here.
   */
  private static readonly REQUIRED_BY_DRIVER = {
    local: [],
    s3: [
      'STORAGE_ENDPOINT',
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ],
  } as const satisfies Record<
    SettingRecord['STORAGE_DRIVER'],
    readonly string[]
  >

  private static readonly SMTP_REQUIRED = [
    'EMAIL_PROVIDER_HOST',
    'EMAIL_PROVIDER_PORT',
    'EMAIL_PROVIDER_USER',
    'EMAIL_PROVIDER_PASSWORD',
  ] as const

  /**
   * Address -> the secret that goes to it. Changing the address requires
   * sending the secret again (`secretToResend`).
   */
  private static readonly ENDPOINT_SECRETS = {
    STORAGE_ENDPOINT: ['STORAGE_SECRET_KEY'],
    EMAIL_PROVIDER_HOST: ['EMAIL_PROVIDER_PASSWORD'],
    MCP_SERVER_URL: ['MCP_SERVER_TOKEN'],
    LLM_BASE_URL: ['LLM_API_KEY', 'OPENAI_API_KEY'],
  } as const satisfies Record<
    SettingEndpointKey,
    readonly [SettingSecretField, ...SettingSecretField[]]
  >

  private constructor(private readonly props: SettingRecord) {}

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: SettingRecord): Setting {
    return new Setting({ ...props })
  }

  /** The step after `step`, or `null` when it is the last one. */
  static nextStep(step: SetupStep): SetupStep | null {
    return Setting.NEXT_STEP[step]
  }

  /**
   * What finishing `step` writes on the installation: the next step, and the
   * end of the wizard when there is none (derived from the order, not set by
   * each step).
   */
  static progressAfter(step: SetupStep): SetupProgress {
    const next = Setting.nextStep(step)
    if (next === null)
      return { SETUP_CURRENT_STEP: null, SETUP_COMPLETED: true }
    return { SETUP_CURRENT_STEP: next }
  }

  /** Installation state, never workspace configuration nor an edit. */
  static isInstanceOnly(key: string): boolean {
    return Setting.INSTANCE_ONLY_PREFIXES.some((prefix) =>
      key.startsWith(prefix),
    )
  }

  /** The theme keys: edited on the installation, not inherited by a workspace. */
  static isInstallationTheme(key: string): boolean {
    return key.startsWith(Setting.INSTALLATION_THEME_PREFIX)
  }

  /**
   * The patch without the theme keys that stay as stored on the installation.
   * The form sends the whole document on every saved card: only what really
   * changed is a theme edit, and the rest neither reaches a workspace document
   * nor runs into the MASTER-only guard of whoever just edits another card.
   */
  static withoutUnchangedTheme(
    patch: SettingPatch,
    installation: SettingRecord | null,
  ): SettingPatch {
    const kept: SettingPatch = { ...patch }
    for (const key of Setting.THEME_KEYS) {
      if (patch[key] === undefined) continue

      // Absent on the installation reads as the factory theme: `default`, no adjustment.
      let factory: string | null = null
      if (key === 'TEMPLATE') factory = TEMPLATE_DEFAULT_ID
      const stored = installation?.[key] ?? factory

      if ((patch[key] ?? null) === stored) delete kept[key]
    }
    return kept
  }

  /**
   * What a patch may write: no installation-only key (`SETUP_`, `MIGRATION_`,
   * the immutable `DATA_`), and no blank secret.
   *
   * The form never receives the stored secret, so it only sends what the user
   * typed: an untouched field comes as `''` or not at all. Writing that would
   * erase the S3 credential, the SMTP password and the LLM key on every save.
   * Absent and blank mean the same: keep what is stored. The price is that a
   * secret cannot be erased through the `PUT`; turning the channel off is the
   * `STORAGE_DRIVER`/`EMAIL_PROVIDER_HOST`, not the credential.
   */
  static editable(patch: SettingPatch): SettingPatch {
    const incoming = Setting.withoutBlankSecrets(patch)

    // Copied by known key: `Object.entries` loses the key/value pair of the
    // `SettingPatch`, and a loose index would bring `any` back.
    const allowed: SettingPatch = {}
    for (const key of Object.keys(incoming)) {
      if (Setting.isInstanceOnly(key)) continue
      if (!Setting.isPatchKey(incoming, key)) continue
      Object.assign(allowed, { [key]: incoming[key] })
    }
    return allowed
  }

  /**
   * `MODEL_CLONE_TABLES` holds real tables only: the built-in templates are
   * not tables, and what is not an ObjectId matches nothing.
   */
  static cloneTables(ids: ReadonlyArray<string>): string[] {
    return ids.filter(
      (id) => !BUILTIN_TABLE_TEMPLATE_IDS.has(id) && OBJECT_ID_REGEX.test(id),
    )
  }

  private static isPatchKey(
    patch: SettingPatch,
    key: string,
  ): key is keyof SettingPatch {
    return key in patch
  }

  private static withoutBlankSecrets(patch: SettingPatch): SettingPatch {
    const cleaned: SettingPatch = { ...patch }
    for (const key of SETTING_SECRET_FIELDS) {
      if (!(key in cleaned)) continue
      if (cleaned[key]?.trim()) continue
      delete cleaned[key]
    }
    return cleaned
  }

  /**
   * Is the wizard open at `step`? Refuses when the setup is over or the wizard
   * is at another step (an old document without the step reads `admin`).
   */
  openStep(step: SetupStep): Either<SetupStepError, Setting> {
    if (this.props.SETUP_COMPLETED)
      return left({ code: 'SETUP_ALREADY_COMPLETED' })

    if (this.props.SETUP_CURRENT_STEP !== step) {
      return left({
        code: 'SETUP_WRONG_STEP',
        expected: this.props.SETUP_CURRENT_STEP ?? 'admin',
      })
    }

    return right(this)
  }

  /**
   * Chooses the data-table database: once. The same choice again is
   * idempotent (the step may fail after writing and the retry must pass); a
   * different one is refused.
   */
  chooseDataDriver(
    driver: DataDriver,
  ): Either<DataDriverChoiceError, DataDriverChoice> {
    if (this.props.DATA_DRIVER === driver) return right('kept')
    if (this.props.DATA_DRIVER)
      return left({ code: 'DATA_DRIVER_ALREADY_CHOSEN' })

    this.props.DATA_DRIVER = driver
    return right('chosen')
  }

  /**
   * Applies an edit: refuses when the **resulting** configuration (stored +
   * patch, not the body alone) lacks what its storage driver or its SMTP
   * needs, and returns what may be written (`editable`). A `PUT` may send
   * only `STORAGE_DRIVER: 's3'` with the rest already stored, or none of it.
   */
  configure(patch: SettingPatch): Either<SettingConfigureError, SettingPatch> {
    const merged = { ...this.props, ...Setting.withoutBlankSecrets(patch) }

    const required =
      Setting.REQUIRED_BY_DRIVER[merged.STORAGE_DRIVER] ??
      Setting.REQUIRED_BY_DRIVER.local
    const missingStorage = required.filter((key) => !merged[key])
    if (missingStorage.length > 0)
      return left({
        code: 'SETTING_STORAGE_INCOMPLETE',
        fields: missingStorage,
      })

    // SMTP is only required when the host is set: e-mail is optional.
    if (merged.EMAIL_PROVIDER_HOST) {
      const missingSmtp = Setting.SMTP_REQUIRED.filter((key) => !merged[key])
      if (missingSmtp.length > 0)
        return left({ code: 'SETTING_EMAIL_INCOMPLETE', fields: missingSmtp })
    }

    const allowed = Setting.editable(patch)
    Object.assign(this.props, allowed)
    return right(allowed)
  }

  /**
   * The first master-only area (`MASTER_ONLY_KEYS`) the patch changes, or
   * `null`. Whether the actor is the MASTER is the caller's question, asked
   * only when this answers an area.
   */
  masterOnlyChange(patch: SettingPatch): SettingMasterOnlyError | null {
    for (const area of MASTER_ONLY_KEYS) {
      if (area.keys.some((key) => this.changes(patch, key)))
        return { code: area.code }
    }
    return null
  }

  /**
   * The value arrived and differs from the stored one. A blank secret (`''`
   * or `null`) does not count: in the form it means "untouched", and the
   * write keeps the stored one.
   */
  private changes(patch: SettingPatch, key: SettingMasterOnlyKey): boolean {
    const incoming = patch[key]
    if (incoming === undefined) return false
    if (SETTING_SECRET_FIELDS.some((secret) => secret === key) && !incoming)
      return false
    return Setting.scalarText(incoming) !== Setting.scalarText(this.props[key])
  }

  /** The master-only keys are scalar; `null` and absent read as `''`. */
  private static scalarText(
    value: SettingRecord[SettingMasterOnlyKey] | undefined,
  ): string {
    return String(value ?? '')
  }

  /**
   * The secret that has to be sent again, or `null`.
   *
   * The secret is write-only (omitted means "untouched"), so changing only
   * the address sent the stored secret to the new server -- whoever changed
   * it. Applies when `incoming` arrived (`undefined` = untouched), differs from
   * the stored one, there is a stored secret for that address and the `patch`
   * brought none.
   */
  secretToResend(
    endpoint: SettingEndpointKey,
    incoming: string | null | undefined,
    patch: SettingSecretPatch,
  ): SettingSecretField | null {
    if (incoming === undefined) return null
    if (String(incoming ?? '') === String(this.props[endpoint] ?? ''))
      return null

    const secrets = Setting.ENDPOINT_SECRETS[endpoint]
    const hasSecret = secrets.some((key) => Boolean(this.props[key]))
    const resent = secrets.some((key) => Boolean(patch[key]))
    if (!hasSecret || resent) return null
    return secrets[0]
  }

  get setupCompleted(): boolean {
    return this.props.SETUP_COMPLETED
  }

  get setupStep(): SetupStep | null {
    return this.props.SETUP_CURRENT_STEP
  }

  get dataDriver(): DataDriver | null {
    return this.props.DATA_DRIVER ?? null
  }

  snapshot(): Readonly<SettingRecord> {
    return { ...this.props }
  }
}
