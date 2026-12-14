import { type DataDriver } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DataDriverChoice } from '#core/data-driver-choice'
import { SettingRepository } from '#repositories/setting/setting.repository'

/**
 * Which database stores the dynamic tables of this installation.
 *
 * It is read from the **instance** Setting (`workspace: null`), written only
 * once by the Setup Wizard `database` step and immutable afterwards: the key has the
 * `DATA_` prefix, which `Setting.editable` discards. An installation
 * older than this choice is Mongo (migration 60 stamps it).
 */
@Service()
export default class DataDriverConfigService {
  constructor(private readonly settings: SettingRepository) {}

  /**
   * Remembered for the life of the process once stored (`DataDriverChoice`),
   * the same memory the N:N pivot repository reads.
   */
  async driver(): Promise<DataDriver> {
    // The installation Setting is not scoped, and the read runs on any plane
    // (global hook, script, worker): the stored field, read straight.
    return DataDriverChoice.resolve(() => this.settings.storedDataDriver())
  }

  /** Forgets the memoized value — only the wizard calls it, when writing the choice. */
  reset(): void {
    DataDriverChoice.forget()
  }
}
