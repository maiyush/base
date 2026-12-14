import {
  type DataDriver,
  AUDIT_LOG_ACTIONS_DEFAULT,
  SETTING_SECRET_FIELDS,
  RowValues,
} from '@lowcodejs/shared'
import type {
  Setting,
  SettingPatch,
  SettingSecretField,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document } from 'mongodb'

import { type WorkspaceScopeInput, TenantScope } from '#core/tenant-scope'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { ModelEntity } from '#repositories/shared/model-entity'
import { TableRepository } from '#repositories/table/table.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { DateContract } from '#services/date/date.contract'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

/** 60s: an acceptable tolerance for a configuration toggle. */
const AUDIT_ACTIONS_TTL_MS = 60_000

/**
 * Resolves **which** Setting document a read wants, and opens and seals its
 * secrets.
 *
 * Since the Setting has two planes, a read without a filter is ambiguous: it
 * may return the installation document or any workspace one, depending on the
 * order in the database. This service makes the choice explicit where it is
 * used. No contract (`solid.md` §2): no I/O of its own, the documents come
 * from the `SettingRepository`; the rules of a document live in the `Setting`
 * entity, and the actions apply them before writing here.
 */
@Service()
export default class SettingService {
  constructor(
    private readonly settings: SettingRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly tables: TableRepository,
    private readonly crypto: SecretCryptoContract,
    private readonly date: DateContract,
  ) {}

  // The six secrets (S3 credential, SMTP password, LLM keys, MCP token) are
  // `hidden` in the model definition, and stored **sealed** (`enc:v2`,
  // decision #9): `hidden` hides them from a response, it does not protect the
  // database. This is where they come in and out in clear: `opened()` on the
  // four read paths and `sealed()` on the only write one, `updateCurrent`. The
  // consumers -- storage-config, e-mail, chat/LLM, MCP -- read through
  // `current()` and do not know there is a cipher.

  /**
   * The AAD of a Setting secret: only the key name.
   *
   * The workspace is **not** in it, on purpose. Migration 39 and
   * `inheritInstanceInto` copy the stored value from the installation to the
   * default workspace without coming through here -- with the workspace in
   * the AAD, the copied credential would arrive unreadable on the other side.
   * What the AAD has to prevent is the SMTP secret becoming the S3 one, and
   * the key name is enough for that.
   */
  private secretContext(key: SettingSecretField): string {
    return `setting:${key}`
  }

  /** Opens the six secrets of a document read with them. */
  private opened(setting: Setting): Setting {
    for (const key of SETTING_SECRET_FIELDS) {
      const stored = setting[key]
      if (stored === null || stored === undefined) continue

      // Copied by known key: a loose index here would bring `any` back.
      Object.assign(setting, {
        [key]: this.crypto.decrypt(stored, this.secretContext(key)),
      })
    }

    return setting
  }

  /** Seals the secrets the patch brings. */
  private sealed(patch: SettingPatch): SettingPatch {
    const cloaked: SettingPatch = { ...patch }

    for (const key of SETTING_SECRET_FIELDS) {
      const value = cloaked[key]
      if (value === null || value === undefined) continue

      Object.assign(cloaked, {
        [key]: this.crypto.encrypt(value, this.secretContext(key)),
      })
    }

    return cloaked
  }

  /**
   * `MODEL_CLONE_TABLES` points at template tables: the cloning screen needs
   * their name and slug, never the id alone. The table is scoped, and a
   * workspace Setting points at tables of the same workspace: the current
   * filter is the right one. Each loaded table comes as the table read brings
   * it (fields, logo, owner, groups.fields), as the Mongoose populate
   * cascaded the `pre(/^find/)` of Table.
   */
  private async withCloneTables(setting: Setting): Promise<Setting> {
    // An old Setting without the list: nothing to load.
    if (!RowValues.listOrNull(setting.MODEL_CLONE_TABLES)) return setting

    const holder: Document = { MODEL_CLONE_TABLES: setting.MODEL_CLONE_TABLES }
    await this.tables.loadInto(holder, 'MODEL_CLONE_TABLES')

    // No field definition: only the `ObjectId` -> text of a document read.
    const { MODEL_CLONE_TABLES } = ModelEntity.toEntity<
      Pick<Setting, 'MODEL_CLONE_TABLES'>
    >({}, holder)
    return { ...setting, MODEL_CLONE_TABLES }
  }

  /** A document read with its secrets -> the setting as the consumers use it. */
  private async serialize(setting: Setting): Promise<Setting> {
    return this.opened(await this.withCloneTables(setting))
  }

  /**
   * The **installation** document (`workspace: null`): Setup Wizard state and
   * migration markers, and the configuration of the installation plane.
   */
  async instance(): Promise<Setting | null> {
    const setting = await this.settings.findInstance()
    if (!setting) return null

    return this.serialize(setting)
  }

  /**
   * The configuration of a given workspace (outside the request scope),
   * created on the first read for a workspace that has none, with the
   * definition defaults.
   */
  async forWorkspace(workspaceId: string): Promise<Setting> {
    // Read first. The upsert was the path of every call, and `current()` runs
    // several times per request (storage, e-mail, audit, chat): each one
    // became a write.
    const existing = await this.settings.findForWorkspace(workspaceId)
    const setting = existing ?? (await this.settings.ensureFor(workspaceId))
    return this.serialize(setting)
  }

  /**
   * Short memo of the audit actions, keyed by workspace. It lives **here**,
   * not in the hook that consumes it: `current()` may write, the log hook runs
   * on **every** response, and the owner of the Setting knows what a read of
   * it costs. 60s is an acceptable tolerance for a configuration toggle.
   */
  private readonly auditActionsCache = new Map<
    string,
    { value: string[]; expiresAt: number }
  >()

  async auditActions(): Promise<string[]> {
    const key = String(TenantScope.currentWorkspaceId() ?? 'installation')
    const cached = this.auditActionsCache.get(key)
    if (cached && cached.expiresAt > this.date.now().getTime())
      return cached.value

    const setting = await this.current()
    const value = setting?.AUDIT_LOG_ACTIONS ?? AUDIT_LOG_ACTIONS_DEFAULT

    this.auditActionsCache.set(key, {
      value,
      expiresAt: this.date.now().getTime() + AUDIT_ACTIONS_TTL_MS,
    })

    return value
  }

  /**
   * The configuration of the **current plane**: branding, locale, storage,
   * SMTP, AI, upload, paging. Without a workspace in the context the request
   * is the installation's: its document, for the reads that only want
   * defaults (e.g. the upload limit on a setup route), never another
   * workspace's configuration.
   */
  async current(): Promise<Setting> {
    const workspaceId = TenantScope.currentWorkspaceId()
    if (workspaceId) return this.forWorkspace(workspaceId)

    const fallback = await this.instance()
    if (fallback) return fallback

    return this.serialize(await this.settings.ensureFor(null))
  }

  /**
   * The plane whose SMTP delivers the authentication e-mail of an account
   * (recovery code, password confirmation, sign-up): the **installation**'s
   * when it has an SMTP server, else the **default workspace**'s (chosen by
   * the MASTER), where the setup and migration 39 left the SMTP of who already
   * used the system. `null` is the installation.
   *
   * Never the request's plane: an anonymous user picks the `x-workspace`, and
   * the SMTP of a workspace is edited by whoever has `MANAGE_SETTINGS` in it.
   */
  async accountEmailPlane(): Promise<WorkspaceScopeInput | null> {
    // On the installation plane: inside a workspace the scope filter would not
    // find the installation document.
    const instance = await TenantScope.runInInstallationScope(() =>
      this.instance(),
    )
    if (instance?.EMAIL_PROVIDER_HOST) return null

    const workspace = await this.workspaces.findActiveDefault()
    if (!workspace) return null

    return workspace.plane()
  }

  /**
   * Writes the configuration of the **current plane**: the workspace document
   * when there is one, the installation's when there is none. `patch` comes
   * through `Setting.editable` (or `Setting.configure`), which drops the
   * installation-only keys and the blank secrets: what is left is a real
   * secret, sealed here, never raw in the collection.
   */
  async updateCurrent(patch: SettingPatch): Promise<Setting> {
    const updated = await this.settings.updateFor(
      TenantScope.currentWorkspaceId(),
      this.sealed(patch),
    )
    return this.serialize(updated)
  }

  /**
   * At the end of the wizard the default workspace receives what the
   * installation has and it does not yet. The wizard runs without
   * `X-Workspace`, so what it configured (name, logos, storage, SMTP, upload,
   * paging) is on the installation document -- and whoever uses the
   * installation enters the default workspace, whose Setting was born empty.
   * The same that migration 39 does for an installation that already existed.
   */
  async seedDefaultWorkspace(): Promise<void> {
    const workspace = await this.workspaces.findActiveDefault()
    if (!workspace) return

    await this.settings.inheritInstanceInto(workspace.id)
  }

  /** The data-table database of this installation; `null` before the choice. */
  async dataDriver(): Promise<DataDriver | null> {
    const instance = await this.instance()
    return instance?.DATA_DRIVER ?? null
  }
}
