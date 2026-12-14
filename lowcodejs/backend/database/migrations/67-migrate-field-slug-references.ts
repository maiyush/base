/**
 * Updates the slug references that 29 forgot when renaming fields.
 *
 * 29 swapped the field slugs with a special character ("processo-sei-n.")
 * for a clean slug and updated the table, `_schema`, orders, the
 * cascade-dropdown config and the key in the rows. Three places that also hold the slug
 * were left with the old one:
 *
 *  - `relationship-definitions`: `source.field.slug` / `target.field.slug`;
 *  - `conditional_fields_configs`: `rules[].sourceFieldSlug`;
 *  - the row-access state in `extension-workspace-states.tableSettings`:
 *    `visibility.fieldSlug`, `fieldVisibility.fieldSlug` and the
 *    `dateWindow.validFromSlug`/`validUntilSlug`.
 *
 * In the first two the field **id** is written alongside: the right slug is the
 * one of the field with that id, today. It is a generic fix for a stale slug, and
 * not only for 29's debt.
 *
 * Row-access keeps only the slug. There the old slug is recognized by the same
 * path that generated it: field creation before 29 did
 * `slugify(name, { lower: true, trim: true })`, without `strict`. A written slug
 * that no longer exists in the table is matched with the field whose `name` generates it by
 * that rule; without a unique match, it stays as is.
 *
 * Does not edit 29: an applied migration does not change, it is fixed with another one.
 * Idempotent: only writes where the written slug differs from the current one.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/67-migrate-field-slug-references.ts
 */
import type { Db } from 'mongodb'
import { ObjectId } from 'mongodb'
import slugify from 'slugify'

import { ModelCast } from '#repositories/shared/model-cast'

import { MigrationRunner } from '../runners/migration-runner'

type FieldDocument = { _id: ObjectId; slug?: string; name?: string }

class MigrateFieldSlugReferences {
  static async slugById(db: Db): Promise<Map<string, string>> {
    const fields = await db
      .collection<FieldDocument>('fields')
      .find({}, { projection: { slug: 1 } })
      .toArray()
    const map = new Map<string, string>()
    for (const field of fields) {
      if (field.slug) map.set(String(field._id), field.slug)
    }
    return map
  }

  static async fixDefinitions(
    db: Db,
    slugs: ReadonlyMap<string, string>,
  ): Promise<number> {
    const definitions = db.collection('relationship-definitions')
    let fixed = 0
    for (const definition of await definitions.find({}).toArray()) {
      const set: Record<string, string> = {}
      for (const side of ['source', 'target'] as const) {
        const endpoint = definition[side]
        if (
          !ModelCast.isPlainObject(endpoint) ||
          !ModelCast.isPlainObject(endpoint.field)
        )
          continue
        const current = slugs.get(String(endpoint.field._id))
        if (current && current !== endpoint.field.slug)
          set[`${side}.field.slug`] = current
      }
      if (Object.keys(set).length === 0) continue
      await definitions.updateOne({ _id: definition._id }, { $set: set })
      fixed += 1
    }
    return fixed
  }

  static async fixConditionalRules(
    db: Db,
    slugs: ReadonlyMap<string, string>,
  ): Promise<number> {
    const configs = db.collection('conditional_fields_configs')
    let fixed = 0
    for (const config of await configs.find({}).toArray()) {
      if (!Array.isArray(config.rules)) continue
      let changed = false
      const rules = config.rules.map((rule: unknown) => {
        if (!ModelCast.isPlainObject(rule)) return rule
        const current = slugs.get(String(rule.sourceFieldId))
        if (!current || current === rule.sourceFieldSlug) return rule
        changed = true
        return { ...rule, sourceFieldSlug: current }
      })
      if (!changed) continue
      await configs.updateOne({ _id: config._id }, { $set: { rules } })
      fixed += 1
    }
    return fixed
  }

  /** The slug field creation generated before 29 (without `strict`). */
  static legacySlug(name: string): string {
    return slugify(name, { lower: true, trim: true })
  }

  /**
   * The current slug for a written slug: the same, if it still exists in the table; the one of
   * the only field whose name generated the written one by the old rule; otherwise, nothing.
   */
  static resolveSlug(
    stored: unknown,
    fields: ReadonlyArray<FieldDocument>,
  ): string | null {
    if (typeof stored !== 'string' || stored.length === 0) return null
    if (fields.some((field) => field.slug === stored)) return null
    const matches = fields.filter(
      (field) =>
        typeof field.name === 'string' &&
        MigrateFieldSlugReferences.legacySlug(field.name) === stored,
    )
    if (matches.length !== 1) return null
    return matches[0]?.slug ?? null
  }

  static async fixRowAccess(db: Db): Promise<number> {
    const states = db.collection('extension-workspace-states')
    const tables = db.collection('tables')
    const fieldsCol = db.collection<FieldDocument>('fields')
    let fixed = 0

    for (const state of await states.find({}).toArray()) {
      if (!ModelCast.isPlainObject(state.tableSettings)) continue
      const set: Record<string, string> = {}

      for (const [tableId, settings] of Object.entries(state.tableSettings)) {
        if (!ModelCast.isPlainObject(settings) || !ObjectId.isValid(tableId))
          continue
        const table = await tables.findOne(
          { _id: ObjectId.createFromHexString(tableId) },
          { projection: { fields: 1 } },
        )
        if (!table || !Array.isArray(table.fields)) continue
        const fields = await fieldsCol
          .find(
            { _id: { $in: table.fields } },
            { projection: { slug: 1, name: 1 } },
          )
          .toArray()

        const paths: Array<[string, unknown]> = []
        if (ModelCast.isPlainObject(settings.visibility))
          paths.push(['visibility.fieldSlug', settings.visibility.fieldSlug])
        if (ModelCast.isPlainObject(settings.fieldVisibility))
          paths.push([
            'fieldVisibility.fieldSlug',
            settings.fieldVisibility.fieldSlug,
          ])
        if (ModelCast.isPlainObject(settings.dateWindow)) {
          paths.push([
            'dateWindow.validFromSlug',
            settings.dateWindow.validFromSlug,
          ])
          paths.push([
            'dateWindow.validUntilSlug',
            settings.dateWindow.validUntilSlug,
          ])
        }

        for (const [path, stored] of paths) {
          const current = MigrateFieldSlugReferences.resolveSlug(stored, fields)
          if (current) set[`tableSettings.${tableId}.${path}`] = current
        }
      }

      if (Object.keys(set).length === 0) continue
      await states.updateOne({ _id: state._id }, { $set: set })
      fixed += 1
    }

    return fixed
  }
}

await MigrationRunner.runMigration({
  title: 'Referências por slug de campo depois da 29',
  marker: 'MIGRATION_FIELD_SLUG_REFERENCES_AT',
  async run({ db, logger }): Promise<string> {
    const slugs = await MigrateFieldSlugReferences.slugById(db)

    const definitions = await MigrateFieldSlugReferences.fixDefinitions(
      db,
      slugs,
    )
    const rules = await MigrateFieldSlugReferences.fixConditionalRules(
      db,
      slugs,
    )
    const rowAccess = await MigrateFieldSlugReferences.fixRowAccess(db)

    logger.item(`${definitions} definição(ões) de relacionamento`)
    logger.item(`${rules} config(s) de campos condicionais`)
    logger.item(`${rowAccess} estado(s) do row-access`)

    const total = definitions + rules + rowAccess
    if (total === 0) return 'nenhuma referência defasada'
    return `${total} documento(s) com o slug atualizado`
  },
})
