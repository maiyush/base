import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'

import type {
  ExtensionRuntimeContext,
  ExtensionRuntimeStep,
  ExtensionRuntimeStopStep,
} from './extension-runtime.contract'
import { ExtensionRuntimeContract } from './extension-runtime.contract'

@Service()
export default class ExtensionRuntimeService implements ExtensionRuntimeContract {
  private readonly steps: ExtensionRuntimeStep[] = []
  private readonly stopSteps: ExtensionRuntimeStopStep[] = []

  onServerStart(step: ExtensionRuntimeStep): void {
    this.steps.push(step)
  }

  async startAll(context: ExtensionRuntimeContext): Promise<number> {
    let started = 0

    for (const step of this.steps) {
      try {
        await step(context)
        started += 1
      } catch (error) {
        // An extension that fails to start does not bring down the server: the others and the
        // core go on, and its registration is already in the database.
        logger.error({ err: error }, '[Extensions] passo de runtime falhou:')
      }
    }

    return started
  }

  onServerStop(step: ExtensionRuntimeStopStep): void {
    this.stopSteps.push(step)
  }

  async stopAll(): Promise<void> {
    const results = await Promise.allSettled(
      this.stopSteps.map(async (step) => step()),
    )
    for (const result of results) {
      if (result.status === 'rejected') {
        logger.error(
          { err: result.reason },
          '[Extensions] passo de desligamento falhou:',
        )
      }
    }
  }
}
