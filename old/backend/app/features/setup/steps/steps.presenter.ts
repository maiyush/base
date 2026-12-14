import { SETUP_STEPS } from '@lowcodejs/shared'
import type { SetupStep } from '@lowcodejs/shared'

import type { Setting } from '#domain/setting/setting.entity'

/** What every wizard step answers about the progress. */
export type SetupStepOutput = {
  readonly completed: boolean
  readonly currentStep: SetupStep | null
  readonly hasAdmin: boolean
  readonly steps: typeof SETUP_STEPS
}

/** The installation Setting -> the response shapes of the wizard steps. */
export class SetupPresenter {
  /** A step's answer, from the installation state it left. */
  static step(instance: Setting): SetupStepOutput {
    return {
      completed: instance.setupCompleted,
      currentStep: instance.setupStep,
      hasAdmin: true,
      steps: SETUP_STEPS,
    }
  }
}
