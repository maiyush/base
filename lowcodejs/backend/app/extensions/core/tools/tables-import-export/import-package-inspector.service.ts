import { FIELD_NAME_MAX_LENGTH as NAME_MAX_LENGTH } from '@lowcodejs/shared'
import { FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { MessageKey, Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableRepository } from '#repositories/table/table.repository'
import SlugService from '#services/slug/slug.service'

import type { ExportedField } from './export-table.types'
import ImportMenuService from './import-menu.service'
import type {
  ImportTableUseCasePayload,
  NormalizedPackage,
} from './import-table.types'

export type ImportRenames = Map<string, { name: string; slug: string }>

/**
 * Package ceilings. The only limit was the controller's 50 MB `bodyLimit`, and
 * 50 MB of very dense JSON become hundreds of thousands of fields: each field is a
 * document in `Field`, each table is a collection, and slug normalization
 * is quadratic in scope. Generous numbers for real use; they exist so that a
 * hostile file stops at inspection, before the first write.
 */
const PACKAGE_LIMITS = {
  tables: 50,
  fieldsPerTable: 300,
  groupsPerTable: 50,
  fieldsPerGroup: 100,
  rowsTotal: 100_000,
  menus: 500,
} as const

/**
 * The phase that **reads** the package before any write: checks the metadata of
 * each field, resolves the requested renames and detects what already exists in the
 * target installation.
 *
 * It was ~280 lines inside `ImportTableUseCase`, which had 1693 and mixed
 * inspection with the creation of tables, fields, relationships and menus. Here
 * nothing is stored: it is the step that decides whether the import can start.
 */
@Service()
export default class ImportPackageInspectorService {
  constructor(
    private readonly slugService: SlugService,
    private readonly importMenu: ImportMenuService,
    private readonly menus: MenuRepository,
    private readonly tables: TableRepository,
  ) {}

  /** A field without a title, an invalid slug, a group without a name. `null` = valid package. */
  validate(t: Translate, pkg: NormalizedPackage): HTTPException | null {
    const overflow = this.checkLimits(t, pkg)
    if (overflow) return overflow

    const validateField = (
      field: ExportedField,
      path: string,
    ): HTTPException | null => {
      if (!field.name?.trim()) {
        return HTTPException.BadRequest(
          t('ext_core.field_without_title'),
          'INVALID_FIELD_NAME',
          { field: path },
        )
      }

      if (field.name.length > NAME_MAX_LENGTH) {
        return HTTPException.BadRequest(
          t({
            key: 'ext_core.field_title_too_long',
            params: { nameMaxLength: String(NAME_MAX_LENGTH) },
          }),
          'INVALID_FIELD_NAME',
          { field: path },
        )
      }

      const slugError = this.slugService.getError(field.slug)
      if (slugError) {
        return HTTPException.BadRequest(
          t({ key: 'ext_core.invalid_field_slug', params: { slugError } }),
          'INVALID_FIELD_SLUG',
          { field: path, slug: field.slug },
        )
      }

      return null
    }

    const validateUniqueSlugs = (
      fields: ExportedField[],
      scope: string,
    ): HTTPException | null => {
      const used = new Set<string>()
      for (const field of fields) {
        if (used.has(field.slug)) {
          return HTTPException.BadRequest(
            t('ext_core.duplicate_field_slugs'),
            'DUPLICATE_FIELD_SLUGS',
            { field: scope, slug: field.slug },
          )
        }
        used.add(field.slug)
      }
      return null
    }

    for (const table of pkg.tables) {
      const structure = table.structure
      if (!structure) continue

      const topLevelGroupFields: ExportedField[] = (structure.groups || []).map(
        (group) => ({
          name: group.name,
          slug: group.slug,
          type: FIELD_TYPE.FIELD_GROUP,
          required: false,
          multiple: false,
          format: null,
          showInFilter: false,
          permissions: FieldPresets.permissions(true, true, true),
          widthInForm: null,
          widthInList: null,
          widthInDetail: null,
          defaultValue: null,
          relationship: null,
          dropdown: [],
          category: [],
          group: { slug: group.slug },
        }),
      )

      const topLevelError = validateUniqueSlugs(
        [...(structure.fields || []), ...topLevelGroupFields],
        structure.slug,
      )
      if (topLevelError) return topLevelError

      for (const field of structure.fields || []) {
        const error = validateField(field, `${structure.slug}.${field.slug}`)
        if (error) return error
      }

      for (const group of structure.groups || []) {
        // `topLevelGroupFields` is born from the groups themselves: the field always exists.
        const groupField = topLevelGroupFields.find(
          (field) => field.slug === group.slug,
        )
        if (groupField) {
          const groupFieldError = validateField(
            groupField,
            `${structure.slug}.${group.slug}`,
          )
          if (groupFieldError) return groupFieldError
        }

        const groupError = validateUniqueSlugs(
          group.fields || [],
          `${structure.slug}.${group.slug}`,
        )
        if (groupError) return groupError

        for (const field of group.fields || []) {
          const error = validateField(
            field,
            `${structure.slug}.${group.slug}.${field.slug}`,
          )
          if (error) return error
        }
      }
    }

    return null
  }

  /**
   * Size and count ceiling. It runs before any other check
   * because it is the cheap one: it counts, it does not walk values.
   */
  private checkLimits(
    t: Translate,
    pkg: NormalizedPackage,
  ): HTTPException | null {
    const tooLarge = (unit: MessageKey, limit: number): HTTPException => {
      const what = t(unit)
      return HTTPException.BadRequest(
        t({
          key: 'ext_core.package_too_large',
          params: { what, limit: String(limit) },
        }),
        'PACKAGE_TOO_LARGE',
        { limit: String(limit), what },
      )
    }

    if (pkg.tables.length > PACKAGE_LIMITS.tables) {
      return tooLarge('ext_core.package_unit_tables', PACKAGE_LIMITS.tables)
    }

    if (pkg.menus.length > PACKAGE_LIMITS.menus) {
      return tooLarge('ext_core.package_unit_menus', PACKAGE_LIMITS.menus)
    }

    let totalRows = 0

    for (const table of pkg.tables) {
      totalRows += table.data?.rows?.length ?? 0

      const structure = table.structure
      if (!structure) continue

      if ((structure.fields || []).length > PACKAGE_LIMITS.fieldsPerTable) {
        return tooLarge(
          'ext_core.package_unit_fields_per_table',
          PACKAGE_LIMITS.fieldsPerTable,
        )
      }

      const groups = structure.groups || []
      if (groups.length > PACKAGE_LIMITS.groupsPerTable) {
        return tooLarge(
          'ext_core.package_unit_groups_per_table',
          PACKAGE_LIMITS.groupsPerTable,
        )
      }

      for (const group of groups) {
        if ((group.fields || []).length > PACKAGE_LIMITS.fieldsPerGroup) {
          return tooLarge(
            'ext_core.package_unit_fields_per_group',
            PACKAGE_LIMITS.fieldsPerGroup,
          )
        }
      }
    }

    if (totalRows > PACKAGE_LIMITS.rowsTotal) {
      return tooLarge('ext_core.package_unit_rows', PACKAGE_LIMITS.rowsTotal)
    }

    return null
  }

  // ── Normalization ──────────────────────────────────────────

  /** The trimmed name and its slug; `null` if either of them comes out empty. */
  private buildRename(rawName: string): { name: string; slug: string } | null {
    const name = rawName.trim()
    if (!name) return null
    const slug = this.slugService.normalize(name)
    if (!slug) return null
    return { name, slug }
  }

  /** The table renames requested in the payload, by original slug. */
  computeRenames(
    payload: ImportTableUseCasePayload,
    pkg: NormalizedPackage,
  ): ImportRenames {
    const renames: ImportRenames = new Map()

    // New API: explicit rename by original slug.
    if (payload.tables && payload.tables.length > 0) {
      const knownSlugs = new Set(
        pkg.tables
          .map((t) => t.structure?.slug)
          .filter((s): s is string => Boolean(s)),
      )
      for (const entry of payload.tables) {
        if (!knownSlugs.has(entry.slug)) continue
        const rename = this.buildRename(entry.name)
        if (rename) renames.set(entry.slug, rename)
      }
      return renames
    }

    // Legacy: `name` renames the first/only table of the package.
    const [only] = pkg.tables
    if (payload.name && pkg.tables.length === 1 && only?.structure) {
      const rename = this.buildRename(payload.name)
      if (rename) renames.set(only.structure.slug, rename)
    }

    return renames
  }

  /**
   * Builds the map of menu renames (original `slug` to `{ name, slug }`).
   * It only applies to conflicting menu items; existing parent menus are
   * reused (see `ImportMenuService.parentOriginalIds`/`apply`).
   */
  computeMenuRenames(
    payload: ImportTableUseCasePayload,
    pkg: NormalizedPackage,
  ): ImportRenames {
    const renames: ImportRenames = new Map()
    if (!payload.menus || payload.menus.length === 0) return renames

    const knownSlugs = new Set(pkg.menus.map((m) => m.slug))
    for (const entry of payload.menus) {
      if (!knownSlugs.has(entry.slug)) continue
      const rename = this.buildRename(entry.name)
      if (rename) renames.set(entry.slug, rename)
    }
    return renames
  }

  /**
   * Detects conflicts against the DB **and** among the package's own
   * renames. The error lists always carry the original slug; that way the
   * frontend highlights the right item in the form, regardless of the final slug.
   * Menus that are the **parent** of another of the package are reused when they already
   * exist and never conflict.
   */
  async detectConflicts(
    t: Translate,
    pkg: NormalizedPackage,
    renames: ImportRenames,
    menuRenames: ImportRenames,
  ): Promise<HTTPException | null> {
    const conflictingTables: string[] = [] // originalSlugs
    const duplicateTables: string[] = [] // originalSlugs colidindo dentro do pacote
    const seenSlugs = new Map<string, string>() // newSlug -> originalSlug

    for (const t of pkg.tables) {
      if (!t.structure) continue
      const originalSlug = t.structure.slug
      const newSlug = renames.get(originalSlug)?.slug ?? originalSlug

      if (seenSlugs.has(newSlug)) {
        duplicateTables.push(originalSlug)
      } else {
        seenSlugs.set(newSlug, originalSlug)
      }

      // The slug is the key of the dynamic data collection; it must be unique among
      // ALL tables, including those in the trash. Importing over a
      // "trashed" slug would duplicate the collection and merge the records.
      const existing = await this.tables.detailBySlug(newSlug)
      if (existing) conflictingTables.push(originalSlug)
    }

    // Two tables of the package would end up with the same slug; blocks before the DB.
    if (duplicateTables.length > 0) {
      return HTTPException.BadRequest(
        t('ext_core.duplicate_table_slugs'),
        'DUPLICATE_TABLE_SLUGS',
        { tables: duplicateTables.join(',') },
      )
    }

    // Menus: "parent" items are reused when they already exist; they never
    // conflict. Only the leaf items (not referenced as a parent) can
    // conflict and be renamed. `errors.menus` carries the original slug.
    const parentOriginalIds = this.importMenu.parentOriginalIds(pkg.menus)
    const conflictingMenus: string[] = [] // slugs originais
    const duplicateMenus: string[] = [] // original slugs colliding in the package
    const seenMenuSlugs = new Set<string>()

    for (const m of pkg.menus) {
      if (parentOriginalIds.has(m._originalId)) continue // pai reaproveitado
      const effectiveSlug = menuRenames.get(m.slug)?.slug ?? m.slug

      if (seenMenuSlugs.has(effectiveSlug)) {
        duplicateMenus.push(m.slug)
      } else {
        seenMenuSlugs.add(effectiveSlug)
      }

      if (await this.menus.slugTaken(effectiveSlug))
        conflictingMenus.push(m.slug)
    }

    if (duplicateMenus.length > 0) {
      return HTTPException.BadRequest(
        t('ext_core.duplicate_menu_slugs'),
        'DUPLICATE_MENU_SLUGS',
        { menus: duplicateMenus.join(',') },
      )
    }

    if (conflictingTables.length === 0 && conflictingMenus.length === 0) {
      return null
    }

    if (conflictingTables.length > 0 && conflictingMenus.length === 0) {
      // Keeps legacy code for the single-table case
      return HTTPException.BadRequest(
        t('ext_core.table_slug_already_exists'),
        'TABLE_SLUG_ALREADY_EXISTS',
        { tables: conflictingTables.join(',') },
      )
    }

    return HTTPException.BadRequest(
      t('ext_core.import_conflicts'),
      'IMPORT_CONFLICTS',
      {
        tables: conflictingTables.join(','),
        menus: conflictingMenus.join(','),
      },
    )
  }
}
