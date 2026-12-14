import { DATA_DRIVER, type DataDriver } from '@lowcodejs/shared'
import type {
  Setting as SettingRecord,
  SettingPatch,
  SetupStep,
} from '@lowcodejs/shared'
import type { Document } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import type { SetupProgress } from '#domain/setting/setting.entity'
import { Setting } from '#domain/setting/setting.entity'
import { SETTING_MODEL } from '#models/setting'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'

import { SettingRepository } from './setting.repository'

/** Fields a copy from the installation never carries. */
const NEVER_INHERITED: ReadonlySet<string> = new Set([
  '_id',
  'workspace',
  'createdAt',
  'updatedAt',
])

/**
 * `SettingRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). A document is kept as stored (one per plane, the installation under
 * `null`) and read through the model definition, with its defaults, as the
 * Mongo implementation reads it. Every write and read goes through
 * `structuredClone`, so a spec never changes the "database" by reference.
 */
export class SettingMemoryRepository extends SettingRepository {
  private static readonly FIELDS = ModelRegistry.storedFields(SETTING_MODEL)

  private readonly rows = new Map<string | null, Document>()
  private sequence = 0

  private stored(workspace: string | null): Document | null {
    const row = this.rows.get(workspace)
    if (!row) return null
    return structuredClone(row)
  }

  /** `$set` on the plane's document; `onInsert` only when it is born. */
  private write(
    workspace: string | null,
    changes: Document,
    onInsert: Document = {},
  ): Document {
    const existing = this.rows.get(workspace)
    let next: Document = { ...existing, ...changes }
    if (!existing) {
      // The upsert writes the definition defaults on the born document, as
      // the Mongo one does: a default is stored, not only read.
      this.sequence += 1
      next = {
        ...ModelCast.applyDefaults(SettingMemoryRepository.FIELDS, {}),
        _id: this.sequence.toString(16).padStart(24, '0'),
        ...onInsert,
        ...changes,
        workspace,
      }
    }
    this.rows.set(workspace, structuredClone(next))
    return structuredClone(next)
  }

  private withSecrets(document: Document): SettingRecord {
    const fields = SettingMemoryRepository.FIELDS
    return ModelEntity.toEntity<SettingRecord>(
      fields,
      ModelCast.applyDefaults(fields, document),
      {
        keepHidden: true,
      },
    )
  }

  private state(document: Document): Setting {
    const fields = SettingMemoryRepository.FIELDS
    return Setting.restore(
      ModelEntity.toEntity<SettingRecord>(
        fields,
        ModelCast.applyDefaults(fields, document),
      ),
    )
  }

  async findInstance(): Promise<SettingRecord | null> {
    const row = this.stored(null)
    if (!row) return null
    return this.withSecrets(row)
  }

  async findForWorkspace(workspaceId: string): Promise<SettingRecord | null> {
    const row = this.stored(workspaceId)
    if (!row) return null
    return this.withSecrets(row)
  }

  async ensureFor(workspace: string | null): Promise<SettingRecord> {
    return this.withSecrets(this.write(workspace, {}))
  }

  async updateFor(
    workspace: string | null,
    patch: SettingPatch,
  ): Promise<SettingRecord> {
    return this.withSecrets(this.write(workspace, { ...patch }))
  }

  async findInstanceState(): Promise<Setting | null> {
    const row = this.stored(null)
    if (!row) return null
    return this.state(row)
  }

  async isSetupCompleted(): Promise<boolean> {
    const row = this.stored(null)
    if (!row) return false
    return this.withSecrets(row).SETUP_COMPLETED
  }

  async storedDataDriver(): Promise<DataDriver | null> {
    const row = this.stored(null)
    if (!row) return null
    return this.withSecrets(row).DATA_DRIVER ?? null
  }

  async ensureInstance(): Promise<void> {
    this.write(null, {})
  }

  async saveSetupProgress(progress: SetupProgress): Promise<Setting> {
    return this.state(this.write(null, { ...progress }))
  }

  async claimAdminStep(next: SetupStep | null): Promise<Setting | null> {
    await this.ensureInstance()

    const row = this.stored(null)
    if (!row) return null
    // Read as stored: an old document without the step counts as `admin`.
    const step: unknown = row.SETUP_CURRENT_STEP ?? null
    if (row.SETUP_COMPLETED === true) return null
    if (step !== 'admin' && step !== null) return null

    return this.state(this.write(null, { SETUP_CURRENT_STEP: next }))
  }

  async claimDataDriver(driver: DataDriver): Promise<Setting | null> {
    const row = this.stored(null)
    if (!row) return null
    const stored: unknown = row.DATA_DRIVER ?? null
    if (stored !== null) return null
    return this.state(this.write(null, { DATA_DRIVER: driver }))
  }

  async recordDataDriver(driver: DataDriver): Promise<void> {
    this.write(null, { DATA_DRIVER: driver })
  }

  async inheritInstanceInto(workspaceId: string): Promise<void> {
    const instance = this.stored(null)
    if (!instance) return
    const current = this.stored(workspaceId)

    const patch: Document = {}
    for (const [key, value] of Object.entries<unknown>(instance)) {
      if (NEVER_INHERITED.has(key)) continue
      if (Setting.isInstanceOnly(key) || Setting.isInstallationTheme(key))
        continue
      if (value === null || value === undefined) continue
      if (current?.[key] !== null && current?.[key] !== undefined) continue
      patch[key] = value
    }
    if (Object.keys(patch).length === 0) return

    this.write(workspaceId, patch)
  }

  async completeExistingInstallation(): Promise<void> {
    this.write(
      null,
      { SETUP_COMPLETED: true, SETUP_CURRENT_STEP: null },
      { DATA_DRIVER: DATA_DRIVER.MONGO },
    )
  }

  async deleteForWorkspace(workspaceId: string): Promise<void> {
    this.rows.delete(workspaceId)
  }
}
