/**
 * Remaps the groups of the row access control (row-access) to the
 * copies of the default workspace.
 *
 * 38 **copied** the installation groups into the default workspace and remapped
 * the references it knew (table, field and menu bindings,
 * `encompasses`, members). 41 moved the extension state into the same
 * workspace. Neither of them looked at the row-access `groupMatrix`, which lives
 * in `extension-workspace-states.tableSettings[<tabela>].visibility` and holds
 * **group ids** (`{ VALOR: [ids] }`): it kept pointing to the installation
 * groups, while the accounts became members of the copies. No
 * group in the matrix matched anyone anymore, and on a table with the guard on
 * every non-privileged user stopped seeing any row.
 *
 * The map is the same as 38's: installation group -> default workspace copy with
 * the same `slug`. An id without a copy (deleted group) stays as is.
 *
 * Does not edit 38 nor 41: an applied migration does not change, it is fixed with another one.
 *
 * Idempotent by construction: after the remap the matrix only has workspace
 * ids, which are not in the map; and the marker ensures a single pass.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/64-migrate-row-access-group-matrix.ts
 */
import type { ObjectId } from 'mongodb'

import { ModelCast } from '#repositories/shared/model-cast'

import { DefaultWorkspace } from './_shared.default-workspace'
import { MigrationRunner } from '../runners/migration-runner'

type GroupDocument = { _id: ObjectId; slug?: string }

type StateDocument = {
  _id: ObjectId
  tableSettings?: Record<string, unknown> | null
}

class MigrateRowAccessGroupMatrix {
  /**
   * The matrix with the ids swapped through the map, or `null` when nothing changed. The
   * ids are written as text, as the row-access settings-schema validates them.
   */
  static remapMatrix(
    matrix: Record<string, unknown>,
    map: ReadonlyMap<string, string>,
  ): Record<string, unknown> | null {
    let changed = false
    const next: Record<string, unknown> = {}

    for (const [value, groups] of Object.entries(matrix)) {
      if (!Array.isArray(groups)) {
        next[value] = groups
        continue
      }
      next[value] = groups.map((group) => {
        const copy = map.get(String(group))
        if (copy === undefined) return group
        changed = true
        return copy
      })
    }

    if (!changed) return null
    return next
  }
}

await MigrationRunner.runMigration({
  title: 'Row-access: groupMatrix com os grupos do ambiente padrão',
  marker: 'MIGRATION_ROW_ACCESS_GROUP_MATRIX_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)
    if (!workspaceId) return 'sem ambiente padrão: nada a remapear'

    const groups = db.collection<GroupDocument>('user-groups')
    const installationGroups = await groups.find({ workspace: null }).toArray()
    const copies = await groups.find({ workspace: workspaceId }).toArray()

    const copyBySlug = new Map<string, string>()
    for (const copy of copies) {
      if (copy.slug) copyBySlug.set(copy.slug, String(copy._id))
    }

    const map = new Map<string, string>()
    for (const group of installationGroups) {
      const copy = group.slug && copyBySlug.get(group.slug)
      if (copy) map.set(String(group._id), copy)
    }
    if (map.size === 0) return 'nenhum grupo da instalação com cópia'

    const states = db.collection<StateDocument>('extension-workspace-states')
    const found = await states.find({ workspace: workspaceId }).toArray()
    let tables = 0

    for (const state of found) {
      if (!ModelCast.isPlainObject(state.tableSettings)) continue

      const set: Record<string, unknown> = {}
      for (const [tableId, settings] of Object.entries(state.tableSettings)) {
        if (!ModelCast.isPlainObject(settings)) continue
        const visibility = settings.visibility
        if (
          !ModelCast.isPlainObject(visibility) ||
          !ModelCast.isPlainObject(visibility.groupMatrix)
        )
          continue

        const next = MigrateRowAccessGroupMatrix.remapMatrix(
          visibility.groupMatrix,
          map,
        )
        if (!next) continue
        set[`tableSettings.${tableId}.visibility.groupMatrix`] = next
        tables += 1
        logger.item(`tabela ${tableId}: groupMatrix remapeado`)
      }

      if (Object.keys(set).length > 0) {
        await states.updateOne({ _id: state._id }, { $set: set })
      }
    }

    if (tables === 0) return 'nenhum groupMatrix com grupo da instalação'
    return `${tables} tabela(s) com o groupMatrix remapeado`
  },
})
