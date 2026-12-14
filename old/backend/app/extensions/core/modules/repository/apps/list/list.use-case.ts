import { ROW_STATUS } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { RepositoryApp } from '#extensions/core/modules/repository/repository.types'
import {
  OUTBOUND_REFUSAL,
  HttpOutboundContract,
  OutboundRefusedError,
} from '#services/http-outbound/http-outbound.contract'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import TypeGuardService from '#services/type-guard/type-guard.service'
import { Env } from '#start/env'

type Response = Either<HTTPException, Array<RepositoryApp>>

/**
 * Wait ceiling for the remote repository. Without it a central installation that is
 * down holds the request until the operating system timeout — Node's `fetch`
 * has no deadline of its own.
 */
export const REPOSITORY_TIMEOUT_MS = 10_000

/**
 * Ceiling of the remote catalog. It is metadata of a few dozen apps: 5 MiB is
 * ample room, and without a ceiling the central's response was read whole into the
 * server memory.
 */
const MAX_CATALOG_BYTES = 5 * 1024 * 1024

/**
 * The central's **publisher** endpoint (`catalog/publish/publish.use-case.ts`), and no
 * longer the row route of the `Apps` table.
 *
 * The row route required two manual configurations set right on the central — the table
 * in the installation plane **and** a `PUBLIC` binding on `VIEW_TABLE`/`VIEW_ROW` — and
 * each one failed with a message that did not say what to do: `TABLE_NOT_FOUND`
 * on the first, `401` (which arrived here as `REPOSITORY_UNREACHABLE`) on the second.
 * The publisher resolves the environment on its own and does not go through a table guard.
 *
 * **Switch-over day:** the central must be up to date. Pointing at an old central
 * gives 404 here. There is no fallback to the old path on purpose — it is
 * precisely the path that carried the two traps.
 *
 * **No leading slash**, on purpose: with it `new URL` would discard any
 * path of `REPOSITORY_URL`, and a repository served behind a proxy at
 * `https://host/api` would become `https://host/e/...` without any warning.
 */
const CATALOG_PATH = 'e/core/repository/catalog'

/**
 * The moderation gate is the **row's native status**, and not a dropdown of its own.
 *
 * The original design asked for a DROPDOWN field `status` with the ids
 * `pendente`/`aprovado`/`rejeitado`. **That was never possible:** `status` is the slug
 * of a **native** field (`FIELD_TYPE.STATUS`, values `draft`/`published`), created
 * automatically in every table. Declaring a dropdown with the same name creates no
 * field at all — the native one already takes the slug —, and the published rows came out
 * with `status: ["published"]`, which did not match `'aprovado'`: the catalog answered `[]`
 * with all the apps in there, without any error.
 *
 * Using the native one solves it without new data and without a new field, and says the
 * same thing: a published row shows up in the catalog, a draft does not.
 */
export const PUBLISHED_STATUS: string = ROW_STATUS.PUBLISHED

/**
 * **Consumer** side: the backend acts as a proxy because the central's `CORS_ORIGINS`
 * does not know each installation's domain, and the browser's direct call
 * would die at the preflight. That is why `REPOSITORY_URL` is the address of the central's
 * **API**, not of the site: the site falls into the frontend SSR and answers 500.
 */
@Service()
export default class RepositoryAppListUseCase {
  constructor(
    private readonly setting: SettingService,
    private readonly typeGuard: TypeGuardService,
    private readonly outbound: HttpOutboundContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const setting = await this.setting.current()

      if (setting.REPOSITORY_ENABLED === false) {
        return left(
          HTTPException.ServiceUnavailable(
            t('ext_core.repository_disabled'),
            'REPOSITORY_DISABLED',
          ),
        )
      }

      const base = setting.REPOSITORY_URL?.trim()
      if (!base) {
        return left(
          HTTPException.ServiceUnavailable(
            t('ext_core.repository_not_configured'),
            'REPOSITORY_NOT_CONFIGURED',
          ),
        )
      }

      // The trailing slash is what makes `new URL` treat the base as a directory: without
      // it, `https://host/api` would lose the `/api` when resolving the relative path.
      let root = base
      if (!root.endsWith('/')) root = `${root}/`

      // `PUT /setting` validates the format, but the value comes from the database and may have
      // been stored by another path — a broken address is an invalid configuration,
      // and not an internal error.
      let target: URL
      try {
        target = new URL(CATALOG_PATH, root)
      } catch {
        return left(
          HTTPException.ServiceUnavailable(
            t({ key: 'ext_core.repository_address_invalid', params: { base } }),
            'REPOSITORY_NOT_CONFIGURED',
          ),
        )
      }

      let payload: unknown
      try {
        // `safeFetch`, and not `fetch`: `REPOSITORY_URL` is written by whoever has
        // MANAGE_SETTINGS, and without the guard it points the server at
        // `169.254.169.254` — or at a public host that answers 302 to there.
        // An internal address only with `REPOSITORY_ALLOW_PRIVATE_ENDPOINT` (e2e).
        const response = await this.outbound.safeFetch(
          target,
          { headers: { accept: 'application/json' } },
          {
            allowPrivate: Env.REPOSITORY_ALLOW_PRIVATE_ENDPOINT,
            timeoutMs: REPOSITORY_TIMEOUT_MS,
          },
        )

        if (!response.ok) {
          // The status stays in the server log and NOT in the response. Echoing it returned
          // to the client the result of a request made by the server to an
          // address the client chose: it is the read channel that turns
          // blind SSRF into a port and internal host scan.
          logger.error(
            `[repository][catalog] ${target.href} respondeu ${response.status}`,
          )
          return left(
            HTTPException.BadGateway(
              t('ext_core.repository_unexpected_response'),
              'REPOSITORY_UNREACHABLE',
            ),
          )
        }

        payload = JSON.parse(
          await this.outbound.readTextWithin(response, MAX_CATALOG_BYTES),
        )
      } catch (error) {
        logger.error(
          { err: error },
          `[repository][catalog] falha ao consultar ${target.href}`,
        )

        // A target refused by the guard is a wrong configuration, and not a central that is
        // down. The message does not repeat the address nor the resolved IP: whoever asked
        // for the catalog is not necessarily whoever configured the repository.
        if (
          error instanceof OutboundRefusedError &&
          error.code === OUTBOUND_REFUSAL.TARGET_BLOCKED
        ) {
          return left(
            HTTPException.ServiceUnavailable(
              t('ext_core.repository_address_rejected'),
              'REPOSITORY_NOT_CONFIGURED',
            ),
          )
        }

        return left(
          HTTPException.BadGateway(
            t('ext_core.repository_unreachable'),
            'REPOSITORY_UNREACHABLE',
          ),
        )
      }

      return right(this.normalize(payload))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[repository][catalog][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'REPOSITORY_CATALOG_ERROR',
        ),
      )
    }
  }

  /**
   * The `Apps` table is a regular low-code table, so the response is the paginated
   * row envelope. A row without an attached package does not become an app: there is
   * nothing to install.
   */
  private normalize(payload: unknown): Array<RepositoryApp> {
    if (!this.typeGuard.isPlainObject(payload)) return []
    if (!Array.isArray(payload.data)) return []

    const apps: Array<RepositoryApp> = []

    for (const row of payload.data) {
      if (!this.typeGuard.isPlainObject(row)) continue
      if (!this.isPublished(row.status)) continue

      const fileUrl = this.firstFileUrl(row.arquivo)
      if (!fileUrl) continue

      apps.push({
        id: this.text(row._id),
        name: this.text(row.nome),
        description: this.text(row.descricao),
        category: this.text(row.categoria) || 'Geral',
        version: this.text(row.versao) || '1.0.0',
        author: this.text(row.autor) || 'LowcodeJS',
        tables: this.list(row.tabelas),
        fileUrl,
        // An old central does not send the field: the install stays the guard.
        installable: row.installable !== false,
        ...(row.installable === false && {
          notInstallableReason: this.text(row.notInstallableReason),
        }),
      })
    }

    return apps
  }

  /**
   * Without `status` on the row the item counts as visible: the field is native and always
   * exists today, but an old central may not send it.
   */
  private isPublished(value: unknown): boolean {
    if (value === null || value === undefined) return true
    if (typeof value === 'string') return value.trim() === PUBLISHED_STATUS
    if (!Array.isArray(value)) return true
    if (value.length === 0) return true
    return value.some(
      (item) => typeof item === 'string' && item.trim() === PUBLISHED_STATUS,
    )
  }

  /** A `FILE` field comes back populated: an array of Storage documents with the `url`. */
  private firstFileUrl(value: unknown): string | null {
    if (!Array.isArray(value)) return null

    for (const item of value) {
      if (!this.typeGuard.isPlainObject(item)) continue
      if (typeof item.url === 'string' && item.url.length > 0) return item.url
    }

    return null
  }

  private text(value: unknown): string {
    if (typeof value === 'string') return value.trim()
    if (typeof value === 'number') return String(value)
    // A `USER` field comes back populated; the name is what the screen shows.
    if (Array.isArray(value)) return this.text(value[0])
    if (this.typeGuard.isPlainObject(value)) return this.text(value.name)
    return ''
  }

  /** `tabelas` is a comma-separated text, written by whoever publishes. */
  private list(value: unknown): Array<string> {
    const raw = this.text(value)
    if (!raw) return []
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
  }
}
