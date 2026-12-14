import type { ImportPlan } from '#extensions/core/tools/installation-import/ir.types'
import type { MigrationPlanView } from '#extensions/core/tools/installation-import/plan.types'

import type {
  ImportPlanCreate,
  PlanPatch,
  StoredPlan,
} from './import-plan.repository'
import { ImportPlanRepository } from './import-plan.repository'

/**
 * `ImportPlanRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference. The same owner and target
 * workspace cut as the Mongo one.
 */
export class ImportPlanMemoryRepository extends ImportPlanRepository {
  private readonly rows = new Map<string, ImportPlan>()
  private sequence = 0
  private clock = 0

  async create(data: ImportPlanCreate): Promise<MigrationPlanView> {
    this.sequence += 1
    const row: ImportPlan = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      ...structuredClone(data),
      mode: 'merge',
      createdAt: this.tick(),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
    this.rows.set(row._id, row)
    return this.toView(row)
  }

  async load(id: string, ownerId: string): Promise<StoredPlan | null> {
    const row = this.owned(id, ownerId)
    if (!row) return null
    return structuredClone({
      _id: row._id,
      sourceConnectionId: row.sourceConnectionId,
      targetWorkspace: row.targetWorkspace,
      mode: row.mode,
      errorThreshold: row.errorThreshold,
      tables: row.tables,
    })
  }

  async view(id: string, ownerId: string): Promise<MigrationPlanView | null> {
    const row = this.owned(id, ownerId)
    if (!row) return null
    return this.toView(row)
  }

  async update(
    id: string,
    ownerId: string,
    patch: PlanPatch,
  ): Promise<MigrationPlanView | null> {
    const row = this.owned(id, ownerId)
    if (!row) return null
    Object.assign(row, structuredClone(patch), { updatedAt: this.tick() })
    return this.toView(row)
  }

  private owned(id: string, ownerId: string): ImportPlan | undefined {
    const row = this.rows.get(id)
    if (!row || row.trashed || row.owner !== ownerId) return undefined
    if (row.targetWorkspace !== this.targetPlane()) return undefined
    return row
  }

  private toView(row: ImportPlan): MigrationPlanView {
    return structuredClone({
      _id: row._id,
      sourceConnectionId: row.sourceConnectionId,
      targetWorkspace: row.targetWorkspace,
      mode: row.mode,
      errorThreshold: row.errorThreshold,
      tables: row.tables,
      suggestions: row.suggestions,
      createdAt: row.createdAt.toISOString(),
      updatedAt: (row.updatedAt ?? row.createdAt).toISOString(),
    })
  }

  /** A strictly increasing instant: two writes never share a timestamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000)
  }
}
