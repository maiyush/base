import { getInstanceByToken } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { ExtensionRuntimeContract } from '#services/extension-runtime/extension-runtime.contract'
import ExtensionRuntimeService from '#services/extension-runtime/extension-runtime.service'

import type { ImportWorkerContract } from './import-worker.contract'
import ImportWorkerService from './import-worker.service'

/**
 * Starts the installation import queue worker — at server startup, and
 * not in `onReady`: whoever starts the kernel without being the server (the e2e suite, a
 * script) must not open a queue consumer.
 */
export default function boot(): void {
  const runtime = getInstanceByToken<ExtensionRuntimeContract>(
    ExtensionRuntimeService,
  )
  const worker = getInstanceByToken<ImportWorkerContract>(ImportWorkerService)

  runtime.onServerStart(() => {
    worker.start()
    logger.info('Installation import worker started')
  })
  runtime.onServerStop(async () => {
    await worker.stop()
  })
}
