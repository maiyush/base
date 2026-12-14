import { type EXTENSION_TYPE } from '@lowcodejs/shared'
import type { Extension, ValueOf } from '@lowcodejs/shared'
import { getInstanceByToken, Service } from 'fastify-decorators'

import HTTPException from '#exceptions/http.exception'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'

import type { RequestHook } from './authentication.middleware'

export type ExtensionActiveOptions = {
  readonly pkg: string
  readonly type: ValueOf<typeof EXTENSION_TYPE>
  readonly extensionId: string
}

/**
 * Ensures the extension is enabled and available, shielding routes
 * registered by extensions even when the flag is turned off at runtime.
 */
@Service()
export class ExtensionActiveMiddleware {
  constructor(
    private readonly state: ExtensionStateService,
    private readonly extensions: ExtensionRepository,
    private readonly i18n: I18nService,
  ) {}

  handle(options: ExtensionActiveOptions): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const catalog = await this.extensions.findLiveByKey({
        pkg: options.pkg,
        type: options.type,
        extensionId: options.extensionId,
      })

      // `enabled` comes from the request environment: the same extension may be
      // on for one customer and off for another.
      let extension: Extension | null = null
      if (catalog) extension = await this.state.mergeOne(catalog)

      if (!this.state.isActive(extension)) {
        throw HTTPException.NotFound(
          t('http.extension_not_active'),
          'EXTENSION_NOT_ACTIVE',
        )
      }
    }
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(options: ExtensionActiveOptions): RequestHook {
    return getInstanceByToken(ExtensionActiveMiddleware).handle(options)
  }
}
