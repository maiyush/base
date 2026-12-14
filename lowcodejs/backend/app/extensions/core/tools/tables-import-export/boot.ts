import { getInstanceByToken } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { ExtensionRuntimeContract } from '#services/extension-runtime/extension-runtime.contract'
import ExtensionRuntimeService from '#services/extension-runtime/extension-runtime.service'
import TablePackageService from '#services/table-package/table-package.service'

import type { ImportTableSocketContract } from './import-table-socket.contract'
import ImportTableSocketService from './import-table-socket.service'
import TablePackageProviderService from './table-package-provider.service'

/**
 * Announces this tool as one that knows how to package tables — which is what the environment
 * clone uses, without needing to import the use-cases from here — and schedules the opening
 * of the `/table-import` namespace for when the server is up.
 */
export default function boot(): void {
  getInstanceByToken<TablePackageService>(TablePackageService).register(
    getInstanceByToken<TablePackageProviderService>(
      TablePackageProviderService,
    ),
  )

  getInstanceByToken<ExtensionRuntimeContract>(
    ExtensionRuntimeService,
  ).onServerStart(({ io, jwtDecode }) => {
    getInstanceByToken<ImportTableSocketContract>(
      ImportTableSocketService,
    ).init(io, jwtDecode)
    logger.info('Socket.IO table-import namespace initialized')
  })
}
