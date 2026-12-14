import { left, right } from '@lowcodejs/shared'
import type { Either, SettingPatch, SetupStep } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import { Setting } from '#domain/setting/setting.entity'
import type HTTPException from '#exceptions/http.exception'
import { setupStepException } from '#features/setup/_shared.setup-refusal'
import type { SettingRepository } from '#repositories/setting/setting.repository'
import type SettingService from '#services/setting/setting.service'

/**
 * Base of the Setup Wizard `submit`s: they all open the step through the
 * same guard and advance it the same way. The `Setting` decides whether the
 * step is open and what comes after it; the refusal text lives in
 * `_shared.setup-refusal.ts`, which the `openapi:generate` reads through the
 * `extends` of each route.
 */
export abstract class SetupStepUseCase {
  protected abstract readonly setting: SettingService
  protected abstract readonly settings: SettingRepository

  /**
   * Open when the wizard is at `step`, or when there is no installation
   * document yet; else the refusal: setup already done, or the wizard at
   * another step.
   */
  protected async openStep(
    t: Translate,
    step: SetupStep,
  ): Promise<Either<HTTPException, null>> {
    const instance = await this.settings.findInstanceState()
    if (!instance) return right(null)

    const open = instance.openStep(step)
    if (open.isLeft()) return left(setupStepException(t, open.value))

    return right(null)
  }

  /**
   * Writes the step's configuration and advances the wizard. Two documents:
   * `patch` (name, logos, storage, SMTP...) is configuration and goes to the
   * current plane's Setting; the step is installation state and goes to the
   * installation document. At the end, the default workspace inherits what
   * the wizard configured. Returns the installation state the answer reports.
   */
  protected async advance(
    step: SetupStep,
    patch: SettingPatch,
  ): Promise<Setting> {
    if (Object.keys(patch).length > 0) {
      await this.setting.updateCurrent(Setting.editable(patch))
    }

    const progress = Setting.progressAfter(step)
    const instance = await this.settings.saveSetupProgress(progress)

    if (progress.SETUP_COMPLETED) await this.setting.seedDefaultWorkspace()

    return instance
  }
}
