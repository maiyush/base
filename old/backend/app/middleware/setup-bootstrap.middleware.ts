import { timingSafeEqual } from 'node:crypto'

import type { FastifyRequest } from 'fastify'
import { getInstanceByToken, Service } from 'fastify-decorators'

import HTTPException from '#exceptions/http.exception'
import { SettingRepository } from '#repositories/setting/setting.repository'
import I18nService from '#services/i18n/i18n.service'
import { Env } from '#start/env'

import type { RequestHook } from './authentication.middleware'

/** The header that carries the wizard bootstrap secret. */
export const SETUP_SECRET_HEADER = 'x-setup-secret'

/**
 * Bootstrap window guard.
 *
 * Between starting the instance and completing the setup, `POST /setup/step/admin` was
 * anonymous: the first visitor created the MASTER. And as MASTER they point the SMTP
 * at themselves, which is the damage that **survives** the setup completion — every recovery
 * code issued from then on lands in their mailbox.
 *
 * The other six steps already required MASTER, but borrowed the authority of
 * whoever was just born in the first. That is why the guard holds on all seven.
 */
@Service()
export class SetupBootstrapMiddleware {
  constructor(
    private readonly settings: SettingRepository,
    private readonly i18n: I18nService,
  ) {}

  handle(): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      // Before the secret, and on purpose: a completed installation must not even
      // say these routes exist, much less whether the secret is right. And
      // it is what closes the door for good — the storage and e-mail steps
      // rewrite the S3 credential and the SMTP host, and pointing the SMTP at oneself
      // captures every recovery code issued from then on.
      if (await this.isCompleted()) {
        throw HTTPException.NotFound(
          t('http.route_not_found'),
          'ROUTE_NOT_FOUND',
        )
      }

      if (this.authorizes(request)) return

      throw HTTPException.Forbidden(
        t('http.setup_secret_required'),
        'SETUP_SECRET_REQUIRED',
      )
    }
  }

  /** The `SETUP_COMPLETED` of the **installation** Setting, not of an environment. */
  private async isCompleted(): Promise<boolean> {
    return this.settings.isSetupCompleted()
  }

  /**
   * Whether the request carries the right secret. Serves `GET /setup/status`,
   * which is not blocked: it only shows less to whoever does not carry it.
   */
  authorizes(request: FastifyRequest): boolean {
    const header = request.headers[SETUP_SECRET_HEADER]
    if (typeof header !== 'string') return false

    const offered = Buffer.from(header.trim())
    const expected = Buffer.from(Env.SETUP_BOOTSTRAP_SECRET)

    // `timingSafeEqual` throws with different lengths, so the length comparison
    // comes first — and it leaks nothing the 403 itself did not already
    // leak.
    if (offered.length !== expected.length) return false

    return timingSafeEqual(offered, expected)
  }

  /** Adapter for the route decorator; see `ai-access.middleware.ts`. */
  static hook(): RequestHook {
    return getInstanceByToken(SetupBootstrapMiddleware).handle()
  }
}
