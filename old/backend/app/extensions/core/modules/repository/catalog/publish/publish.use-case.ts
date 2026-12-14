import { RowValues } from '@lowcodejs/shared'
import type { Row, RowFieldValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { PUBLISHED_STATUS } from '#extensions/core/modules/repository/apps/list/list.use-case'
import RepositoryPackageService from '#extensions/core/modules/repository/repository-package.service'
import { PUBLIC_FIELD_SLUGS } from '#extensions/core/modules/repository/repository.types'
import type {
  PublishedCatalog,
  PublishedCatalogRow,
} from '#extensions/core/modules/repository/repository.types'
import { TableRepository } from '#repositories/table/table.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'
import TypeGuardService from '#services/type-guard/type-guard.service'

type Response = Either<HTTPException, PublishedCatalog>

/** Slug of the low-code table that holds the catalog in this installation. */
const CATALOG_TABLE_SLUG = 'apps'

/**
 * One page is enough, and the ceiling is the same the consumer asked for on the row route:
 * the catalog is curated, it is not a feed.
 */
const CATALOG_LIMIT = 100

/**
 * **Publisher** side of the apps repository: it is what the central installation serves,
 * and the counterpart of `apps/list/list.use-case.ts`, which is the consumer side.
 *
 * It exists because the catalog was read through the row route of the `Apps` table
 * (`GET /tables/apps/rows/paginated`), and that required **two** manual
 * configurations on the central, each one failing with a message that did not say what
 * to do:
 *
 *  1. the table had to be in the installation plane, because the consumer fetches
 *     without the `x-workspace` header (it would have no way to know the slug of an
 *     environment of the central, and pinning one would break every client installation
 *     on the day the central renamed it). Outside of there, `TABLE_NOT_FOUND`;
 *  2. `VIEW_TABLE` and `VIEW_ROW` had to have a `PUBLIC` binding. Without that, 401 —
 *     which on the client showed up as `REPOSITORY_UNREACHABLE`.
 *
 * Here both stop being configuration: this use-case **enters the default
 * environment** on its own, and does not go through `TableAccessMiddleware`. Entering the
 * environment is also what makes the `arquivo` populate reach the attachment, because
 * `Storage` is a scoped model — a package uploaded inside the environment was invisible
 * to a read made in the installation plane, and the consumer silently discarded the app
 * for lack of `arquivoUrl`.
 *
 * The environment is the **default** one (`isDefault`), and not a configurable one, because
 * it is the only one whose `dataDatabase` is the installation's `DB_DATA_DATABASE` and whose
 * `storagePrefix` is empty: the key of each published file stays valid without a
 * prefix, which is what keeps the package URL stable.
 *
 * Setting up the central: an `Apps` table (slug `apps`) **in the default environment**, with
 * the `PUBLIC_FIELD_SLUGS` fields (`arquivo` is FILE with the exporter's package,
 * `autor` is USER). No `status` field: the gate is the row's native status.
 * MASTER turns on `REPOSITORY_CATALOG_PUBLISHED` in the default environment's Setting
 * (`PUT /setting`); off, the route answers 404 (F7-08).
 * Check with `curl <API>/e/core/repository/catalog`, without a cookie or header.
 * The package goes up to the storage of the default environment's Setting; without a
 * `STORAGE_DRIVER` there, it falls back to the container's local `_storage/`.
 */
@Service()
export default class RepositoryCatalogPublishUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly typeGuard: TypeGuardService,
    private readonly workspaces: WorkspaceRepository,
    private readonly tables: TableRepository,
    private readonly storage: StorageContract,
    private readonly repositoryPackage: RepositoryPackageService,
    private readonly setting: SettingService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Installability verdict per Storage document. A Storage's binary does not
   * change after it is sent (swapping the package creates another document), so the
   * result holds while the process lives and the public route does not re-read each
   * package on every call.
   */
  private readonly installableByStorage = new Map<string, boolean>()

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    const defaultWorkspace = await this.workspaces.findActiveDefault()

    if (!defaultWorkspace) {
      return left(
        HTTPException.ServiceUnavailable(
          t('ext_core.repository_no_default_workspace'),
          'REPOSITORY_NO_DEFAULT_WORKSPACE',
        ),
      )
    }

    const workspace = defaultWorkspace.plane()

    try {
      return await TenantScope.runWithWorkspaceScope(workspace, async () => {
        // Anonymous route: publishes only the installation that turned it on on purpose, in the
        // default environment's Setting. Missing counts as off (F7-08).
        const setting = await this.setting.current()
        if (setting.REPOSITORY_CATALOG_PUBLISHED !== true) {
          return left(
            HTTPException.NotFound(
              t('ext_core.repository_catalog_not_published'),
              'REPOSITORY_CATALOG_NOT_PUBLISHED',
            ),
          )
        }

        const table = await this.tables.activeDetailBySlug(CATALOG_TABLE_SLUG)

        if (!table) {
          return left(
            HTTPException.NotFound(
              t({
                key: 'ext_core.repository_catalog_table_not_found',
                params: { catalogTableSlug: CATALOG_TABLE_SLUG },
              }),
              'REPOSITORY_CATALOG_TABLE_NOT_FOUND',
            ),
          )
        }

        // The `status` goes into the **query**, and not only into the in-memory filter. The
        // ceiling of 100 was applied before the filter: the central read the first 100
        // rows of the table and only then discarded the drafts, so
        // a catalog with 40 drafts published 60 apps and hid the
        // published ones that came after the hundredth row — no error, no
        // symptom, and the page changed size depending on who drafted.
        const rows = await this.rowService.findMany({
          table,
          skip: 0,
          limit: CATALOG_LIMIT,
          guardQuery: { status: PUBLISHED_STATUS },
        })

        // The second guard stays: it is the central's **public** response, and the
        // consumer also filters. Two sides, neither trusting the other.
        const visible = rows.filter((row) => this.isPublished(row.status))

        const data: Array<PublishedCatalogRow> = []
        for (const row of visible) {
          const projected = this.project(row)
          if (!(await this.isInstallable(row.arquivo))) {
            projected.installable = false
            projected.notInstallableReason = 'REPOSITORY_PACKAGE_CARRIES_CODE'
          }
          data.push(projected)
        }

        return right({ data })
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[repository][publish] falha ao ler o catálogo',
      )
      return left(
        HTTPException.InternalServerError(
          t('ext_core.repository_catalog_error'),
          'REPOSITORY_CATALOG_ERROR',
        ),
      )
    }
  }

  /**
   * The install refuses a package with method code after downloading it; the catalog
   * says so beforehand, so the screen does not offer a button that will fail. A package
   * that cannot be read stays installable: the install decides, and it reports the
   * right reason.
   */
  private async isInstallable(value: RowFieldValue): Promise<boolean> {
    const items = RowValues.listOrNull(value)
    if (!items) return true
    const file = RowValues.items(value).find((item) =>
      RowValues.isStorageDocument(item),
    )
    if (!file || !RowValues.isStorageDocument(file)) return true

    const storageId = String(file._id)
    const cached = this.installableByStorage.get(storageId)
    if (cached !== undefined) return cached

    let installable = true
    try {
      const buffer = await this.storage.readBuffer(storageId)
      if (buffer) {
        const pkg: unknown = JSON.parse(buffer.toString('utf8'))
        installable = !this.repositoryPackage.carriesMethodCode(pkg)
      }
    } catch {
      return true
    }

    this.installableByStorage.set(storageId, installable)
    return installable
  }

  /**
   * The gate is the **row's native status** (`draft`/`published`), not a moderation
   * dropdown — see `PUBLISHED_STATUS` on the consumer for why.
   *
   * **Closes on absence.** The guard was tolerant: a `status` that was null, missing,
   * empty or of an unexpected type counted as published. Here that is the
   * opposite of what is wanted — this is the central's *public* response, and whatever
   * escapes it takes the package URL along. `status` is a native field and always
   * exists on the row; every form in which it does **not** say `published` is a row
   * nobody released. The consumer side's tolerance stays where it is,
   * where it serves to talk to an old central.
   */
  private isPublished(value: RowFieldValue): boolean {
    return RowValues.texts(value).some(
      (text) => text.trim() === PUBLISHED_STATUS,
    )
  }

  /**
   * The envelope is the row shape **on purpose**: the consumer has a
   * `normalize()` that already knows how to read that shape (`FILE` field as a Storage array,
   * `USER` populated, native `status`), and changing the contract here would require
   * changing both sides at the same time on installations that update at different
   * paces.
   */
  private project(row: Row): PublishedCatalogRow {
    const projected: PublishedCatalogRow = { _id: String(row._id) }

    for (const slug of PUBLIC_FIELD_SLUGS) {
      const value = row[slug]
      if (value === undefined) continue
      if (slug === 'arquivo') {
        projected.arquivo = this.files(value)
        continue
      }
      if (slug === 'autor') {
        projected.autor = this.authors(value)
        continue
      }
      projected[slug] = value
    }

    return projected
  }

  /**
   * From the `USER` field comes **only the name**.
   *
   * `autor` comes back populated as `UserRef`, and `UserRef` is `{ _id, name, email }`
   * — the populate projection exists to avoid loading the password hash, not to
   * decide what is public. This response has no authentication at all: the
   * e-mail address of whoever publishes on the central went out to anyone who
   * hit the route, and a central with many apps became a list of invitation
   * e-mails. The `_id` comes along, which is an internal id of the central and says
   * nothing to the client.
   *
   * The wire contract does not change: the consumer's `normalize()` reads `autor` as a
   * list or object and takes `.name` from it, so a new central and an old client
   * keep understanding each other.
   */
  private authors(value: RowFieldValue): Array<{ name: string }> {
    const authors: Array<{ name: string }> = []

    for (const item of RowValues.itemsOf(value)) {
      if (!this.typeGuard.isPlainObject(item)) continue
      const name = RowValues.nonEmptyText(item.name)
      if (name) authors.push({ name })
    }

    return authors
  }

  /**
   * From the Storage document comes only what the client screen uses. `filename`,
   * `location`, `uploadId` and the like are internal details of the central and have no
   * reason to cross the network.
   */
  private files(value: RowFieldValue): PublishedCatalogRow['arquivo'] {
    const files: NonNullable<PublishedCatalogRow['arquivo']> = []

    for (const item of RowValues.items(value)) {
      if (!RowValues.isStorageDocument(item)) continue
      const url = RowValues.nonEmptyText(item.url)
      if (!url) continue

      const originalName = RowValues.textOrNull(item.originalName) ?? ''
      const size = RowValues.numberOrNull(item.size) ?? 0

      files.push({ url, originalName, size })
    }

    return files
  }
}
