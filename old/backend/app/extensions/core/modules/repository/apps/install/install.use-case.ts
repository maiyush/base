import type {
  JsonObject,
  Merge,
  RepositoryInstallValidator,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import RepositoryAppListUseCase, {
  REPOSITORY_TIMEOUT_MS,
} from '#extensions/core/modules/repository/apps/list/list.use-case'
import RepositoryPackageService from '#extensions/core/modules/repository/repository-package.service'
import type {
  RepositoryInstallResult,
  RepositoryRename,
} from '#extensions/core/modules/repository/repository.types'
import TablesImportExportTableImportUseCase from '#extensions/core/tools/tables-import-export/tables/import/import.use-case'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableRepository } from '#repositories/table/table.repository'
import {
  OUTBOUND_REFUSAL,
  HttpOutboundContract,
  OutboundRefusedError,
} from '#services/http-outbound/http-outbound.contract'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'
import TypeGuardService from '#services/type-guard/type-guard.service'
import { Env } from '#start/env'

type Payload = Merge<z.infer<typeof RepositoryInstallValidator>, WithActor>

type Response = Either<HTTPException, RepositoryInstallResult>

/** A renamable item of the package: table or menu item. */
type Renameable = {
  readonly slug: string
  readonly name: string
}

/** What goes to the import and what the result warns was renamed. */
type RenameResolution = {
  readonly payload: Array<Renameable>
  readonly renamed: Array<RepositoryRename>
}

/**
 * Ceiling of the downloaded package. The import accepts a body of up to 50 MB; stopping
 * before that keeps the request memory predictable even with a hostile repository.
 */
const MAX_PACKAGE_BYTES = 20 * 1024 * 1024

/** Same limit as `ImportTableValidator` for `tables[].name`. */
const TABLE_NAME_MAX_LENGTH = 40
/** Same limit as `ImportTableValidator` for `menus[].name`. */
const MENU_NAME_MAX_LENGTH = 120

/** Ceiling of suffix attempts. 99 namesakes is already another problem. */
const MAX_RENAME_ATTEMPTS = 99

/**
 * The `arquivoUrl` comes from the **remote** catalog: whoever controls the central chose
 * the address this installation fetches, and the `fetch` leaves from inside its network.
 * That deserves a closed scheme and a target that is not an internal address.
 */
const ALLOWED_PACKAGE_PROTOCOLS = ['http:', 'https:'] as const

@Service()
export default class RepositoryAppInstallUseCase {
  // Constructor injection, and not `getInstanceByToken` inside the method: the
  // container resolves the **internal** dependencies of the imported use-case only
  // this way. Same reason documented in `services/workspace/workspace-clone/`.
  constructor(
    private readonly catalog: RepositoryAppListUseCase,
    private readonly importUseCase: TablesImportExportTableImportUseCase,
    private readonly slug: SlugService,
    private readonly typeGuard: TypeGuardService,
    private readonly menus: MenuRepository,
    private readonly tables: TableRepository,
    private readonly repositoryPackage: RepositoryPackageService,
    private readonly outbound: HttpOutboundContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const catalog = await this.catalog.execute({
        locale: payload.actor.locale,
      })
      if (catalog.isLeft()) return left(catalog.value)

      // The client sends the app id, never the URL: downloading an address coming from the
      // request body would turn this route into a proxy to the internal network.
      const app = catalog.value.find((item) => item.id === payload.appId)
      if (!app) {
        return left(
          HTTPException.NotFound(
            t('ext_core.repository_app_not_found'),
            'REPOSITORY_APP_NOT_FOUND',
          ),
        )
      }

      // The configured central gets no bypass: the catalogue fetch is already
      // guarded (public address only), so `allowPrivate` for its origin never
      // served an internal central; it only opened a DNS-rebinding window
      // between the catalogue and the unpinned download. The one escape is
      // `REPOSITORY_ALLOW_PRIVATE_ENDPOINT`, the same for catalogue and
      // package, off by default (the e2e central is its own API on loopback).
      const untrusted = await this.rejectUntrustedUrl(t, app.fileUrl)
      if (untrusted) return left(untrusted)

      const downloaded = await this.download(t, app.fileUrl)
      if (downloaded.isLeft()) return left(downloaded.value)

      const pkg = downloaded.value
      if (!this.isLowCodePackage(pkg)) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.repository_invalid_package'),
            'REPOSITORY_INVALID_PACKAGE',
          ),
        )
      }

      // The import already discards `methods`, but there the discard is silent. A catalog
      // app that tries to bring a server-side script is not a valid package
      // that needs cleaning: it is a package this installation refuses.
      if (this.repositoryPackage.carriesMethodCode(pkg)) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.repository_package_carries_code'),
            'REPOSITORY_PACKAGE_CARRIES_CODE',
          ),
        )
      }

      const tables = await this.renameTables(pkg)
      const menus = await this.renameMenus(pkg)

      const result = await this.importUseCase.execute({
        fileContent: pkg,
        actor: payload.actor,
        tables: tables.payload,
        menus: menus.payload,
        jobId: payload.jobId,
      })

      if (result.isLeft()) return left(result.value)

      return right({
        ...result.value,
        renamed: [...tables.renamed, ...menus.renamed],
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[repository][install][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'REPOSITORY_INSTALL_ERROR',
        ),
      )
    }
  }

  private async download(
    t: Translate,
    url: string,
  ): Promise<Either<HTTPException, JsonObject>> {
    let raw: string

    try {
      // `safeFetch`, and not `fetch`: `rejectUntrustedUrl` checked the address,
      // but the redirect did not go through it — the central only had to
      // answer 302 to `169.254.169.254`.
      const response = await this.outbound.safeFetch(
        url,
        {},
        {
          protocols: ALLOWED_PACKAGE_PROTOCOLS,
          allowPrivate: Env.REPOSITORY_ALLOW_PRIVATE_ENDPOINT,
          timeoutMs: REPOSITORY_TIMEOUT_MS,
        },
      )

      // The remote status stays in the log: returning it to the client made the download
      // a port and path oracle, the same one the catalog had already closed.
      if (!response.ok) {
        logger.error(
          `[repository][install] pacote respondeu ${response.status}`,
        )
        return left(
          HTTPException.BadGateway(
            t('ext_core.repository_package_download_failed'),
            'REPOSITORY_UNREACHABLE',
          ),
        )
      }

      const declared = Number(response.headers.get('content-length'))
      if (declared > MAX_PACKAGE_BYTES) return left(this.tooLarge(t))

      // `content-length` is whatever the server wants to say, or nothing: the ceiling holds
      // during the read, in bytes (before, `raw.length` counted UTF-16).
      raw = await this.outbound.readTextWithin(response, MAX_PACKAGE_BYTES)
    } catch (error) {
      if (
        error instanceof OutboundRefusedError &&
        error.code === OUTBOUND_REFUSAL.RESPONSE_TOO_LARGE
      ) {
        return left(this.tooLarge(t))
      }
      logger.error({ err: error }, '[repository][install] falha ao baixar')
      return left(
        HTTPException.BadGateway(
          t('ext_core.repository_package_download_failed'),
          'REPOSITORY_UNREACHABLE',
        ),
      )
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (error) {
      logger.error({ err: error }, '[repository][install] pacote nao e JSON')
      return left(
        HTTPException.BadRequest(
          t('ext_core.repository_package_corrupted'),
          'REPOSITORY_INVALID_PACKAGE',
        ),
      )
    }

    if (!this.typeGuard.isPlainObject(parsed)) {
      return left(
        HTTPException.BadRequest(
          t('ext_core.repository_package_corrupted'),
          'REPOSITORY_INVALID_PACKAGE',
        ),
      )
    }

    return right(parsed)
  }

  private tooLarge(t: Translate): HTTPException {
    return HTTPException.PayloadTooLarge(
      t('ext_core.repository_package_too_large'),
      'REPOSITORY_PACKAGE_TOO_LARGE',
    )
  }

  /**
   * Rejects a package address that is not http(s) or that points inside the
   * network itself — cloud metadata, internal service, loopback.
   *
   * Address classification lives in `http-outbound`, and not here: this was the
   * second copy of the same list of ranges, and the local copy did not cover
   * multicast, reserved, NAT64 nor IPv4-mapped in hexadecimal notation.
   *
   * The check here is by prior resolution; what closes rebinding is the
   * download's `safeFetch`, which pins the connection to the approved address.
   */
  private async rejectUntrustedUrl(
    t: Translate,
    raw: string,
  ): Promise<HTTPException | null> {
    const refuse = (): HTTPException =>
      HTTPException.BadRequest(
        t('ext_core.repository_package_url_rejected'),
        'REPOSITORY_PACKAGE_URL_REJECTED',
      )

    let url: URL
    try {
      url = new URL(raw)
    } catch {
      return refuse()
    }

    try {
      await this.outbound.assertOutboundUrl(url, {
        protocols: ALLOWED_PACKAGE_PROTOCOLS,
        allowPrivate: Env.REPOSITORY_ALLOW_PRIVATE_ENDPOINT,
      })
    } catch (error) {
      logger.error({ err: error }, '[repository][install] destino recusado')
      return refuse()
    }

    return null
  }

  private isLowCodePackage(pkg: JsonObject): boolean {
    if (!this.typeGuard.isPlainObject(pkg.header)) return false
    return pkg.header.platform === 'lowcodejs'
  }

  /**
   * Renames every table of the package whose slug already exists in the installation. A
   * name conflict never blocks the install nor overwrites what is already there — the
   * app comes in as "Contatos 2" and the result warns.
   */
  private async renameTables(pkg: JsonObject): Promise<RenameResolution> {
    const items: Array<Renameable> = []

    if (Array.isArray(pkg.tables)) {
      for (const table of pkg.tables) {
        if (!this.typeGuard.isPlainObject(table)) continue
        if (!this.typeGuard.isPlainObject(table.structure)) continue

        const { slug, name } = table.structure
        if (typeof slug !== 'string' || typeof name !== 'string') continue

        items.push({ slug, name })
      }
    }

    return this.resolve(items, TABLE_NAME_MAX_LENGTH, async (candidate) => {
      // No trash filter, same as the import's `detectConflicts`: the slug is the
      // dynamic collection key and stays taken in the trash.
      return this.tables.slugInUse(candidate)
    })
  }

  /**
   * Only the **leaf** items. A menu that is the parent of another menu of the package is
   * reused by Phase E of the import, never recreated — renaming it would break
   * the reuse.
   */
  private async renameMenus(pkg: JsonObject): Promise<RenameResolution> {
    const items: Array<Renameable> = []

    if (Array.isArray(pkg.menus)) {
      const parents = new Set<string>()
      for (const menu of pkg.menus) {
        if (!this.typeGuard.isPlainObject(menu)) continue
        if (typeof menu.parent === 'string') parents.add(menu.parent)
      }

      for (const menu of pkg.menus) {
        if (!this.typeGuard.isPlainObject(menu)) continue

        const { slug, name, _originalId } = menu
        if (typeof slug !== 'string' || typeof name !== 'string') continue
        if (typeof _originalId === 'string' && parents.has(_originalId))
          continue

        items.push({ slug, name })
      }
    }

    return this.resolve(items, MENU_NAME_MAX_LENGTH, (candidate) =>
      this.menus.slugTaken(candidate),
    )
  }

  /**
   * For each item, the first name whose slug is free — free in the database **and**
   * among the slugs the package itself is going to take, otherwise the renamed one would
   * collide with a sibling table that did not need to change.
   */
  private async resolve(
    items: Array<Renameable>,
    maxLength: number,
    isTakenInDatabase: (slug: string) => Promise<boolean>,
  ): Promise<RenameResolution> {
    const reserved = new Set(items.map((item) => item.slug))
    const payload: Array<Renameable> = []
    const renamed: Array<RepositoryRename> = []

    for (const item of items) {
      if (!(await isTakenInDatabase(item.slug))) continue

      reserved.delete(item.slug)

      const name = await this.slug.uniqueAsync(
        item.name,
        async (slug) => reserved.has(slug) || (await isTakenInDatabase(slug)),
        { maxLength, maxAttempts: MAX_RENAME_ATTEMPTS },
      )

      reserved.add(this.slug.normalize(name))
      payload.push({ slug: item.slug, name })
      renamed.push({ from: item.name, to: name })
    }

    return { payload, renamed }
  }
}
