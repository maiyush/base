import { type DataDriver } from '@lowcodejs/shared'
import type {
  Setting as SettingRecord,
  SettingPatch,
  SetupStep,
} from '@lowcodejs/shared'

import type { Setting, SetupProgress } from '#domain/setting/setting.entity'

/**
 * The Setting documents (`domain.md` §5): one per workspace and one for the
 * installation (`workspace: null`). Not scoped: every method names the plane
 * it reads or writes.
 *
 * The configuration reads return the response shape (`SettingRecord`) straight
 * from the query, **with** the six secrets as stored -- sealed. Only the
 * `SettingService` reads them, and it opens them; `MODEL_CLONE_TABLES` comes
 * as ids, loaded by the same service. The wizard state comes as the `Setting`
 * entity, without the secrets.
 */
export abstract class SettingRepository {
  /** The installation document, or `null` before there is one. */
  abstract findInstance(): Promise<SettingRecord | null>

  /** The workspace document, or `null` before there is one. */
  abstract findForWorkspace(workspaceId: string): Promise<SettingRecord | null>

  /**
   * The plane's document (`null` = the installation), born with the
   * definition defaults when missing.
   */
  abstract ensureFor(workspace: string | null): Promise<SettingRecord>

  /**
   * Writes `patch` (already sealed and `Setting.editable`) on the plane's
   * document, creating it when missing.
   */
  abstract updateFor(
    workspace: string | null,
    patch: SettingPatch,
  ): Promise<SettingRecord>

  /** The installation document as the wizard reads it, defaults applied. */
  abstract findInstanceState(): Promise<Setting | null>

  /** The `SETUP_COMPLETED` of the installation, as stored. */
  abstract isSetupCompleted(): Promise<boolean>

  /** The data-table database as stored on the installation document. */
  abstract storedDataDriver(): Promise<DataDriver | null>

  /** Creates the installation document when there is none. */
  abstract ensureInstance(): Promise<void>

  /** Writes the wizard state on the installation, creating it when missing. */
  abstract saveSetupProgress(progress: SetupProgress): Promise<Setting>

  /**
   * Moves the wizard from `admin` to `next` in one conditional write, so two
   * simultaneous submissions cannot both pass; `null` when another one moved
   * it first. An old document without the step counts as `admin`.
   */
  abstract claimAdminStep(next: SetupStep | null): Promise<Setting | null>

  /**
   * Writes the data-table database only where none is stored, in one
   * conditional write; `null` when there is a choice or no document.
   */
  abstract claimDataDriver(driver: DataDriver): Promise<Setting | null>

  /** Writes the data-table database, creating the installation when missing. */
  abstract recordDataDriver(driver: DataDriver): Promise<void>

  /**
   * Copies to the workspace document what the installation has and it does
   * not, as stored (secrets stay sealed: their AAD is only the key name).
   * Installation-only keys never go.
   */
  abstract inheritInstanceInto(workspaceId: string): Promise<void>

  /**
   * Marks the setup of an installation that already has a MASTER as done.
   * Its tables live in Mongo: it was set up before the database choice
   * existed (written only when the document is born; the field is immutable).
   */
  abstract completeExistingInstallation(): Promise<void>

  abstract deleteForWorkspace(workspaceId: string): Promise<void>
}
