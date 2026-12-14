import type { Merge } from '@lowcodejs/shared'

import { TenantScope } from '#core/tenant-scope'
import type {
  FieldSuggestion,
  MigrationPlan,
  MigrationPlanView,
  PlanTable,
} from '#extensions/core/tools/installation-import/plan.types'

/** Plan as the dry-run and the apply need it: without the screen suggestions. */
export type StoredPlan = Merge<
  MigrationPlan,
  { _id: string; targetWorkspace: string | null }
>

/** What the mapping screen stores in the plan (`PATCH /plans/:id`). */
export type PlanPatch = Partial<
  Pick<MigrationPlan, 'tables' | 'errorThreshold'>
>

/** A new plan, as the auto-match built it. */
export type ImportPlanCreate = {
  sourceConnectionId: string
  targetWorkspace: string | null
  errorThreshold: number
  tables: PlanTable[]
  suggestions: Record<string, FieldSuggestion[]>
  owner: string
}

/**
 * Read and edit of the persisted plan (`domain.md` §5), so that dry-run and
 * apply read the plan exactly the same way.
 *
 * The document is global: it is `scoped: false` (see `models/import-plan.ts`), so
 * the read depends on no scope plane, and for that very reason it works
 * the same inside a request and inside the worker, which run in different
 * planes.
 *
 * Every read and write goes through the same cut: the owner and the target
 * environment. `ImportPlan` does not carry `workspaceScope` on purpose: the plan **says**
 * where it imports to, and the environment is a regular field. Without the cut, whoever has the
 * capability in one environment read and edited the plan of another -- and the plan carries
 * the field pairing and the id of the source connection. The owner enters for the same
 * reason: the capability belongs to the environment, and without it whoever had it read the plan of
 * another user.
 */
export abstract class ImportPlanRepository {
  /**
   * The workspace the reading plane imports into: `currentWorkspaceId()`
   * answers `null` on the installation, which is exactly what a plan created
   * there stores.
   */
  protected targetPlane(): string | null {
    return TenantScope.currentWorkspaceId()
  }

  abstract create(data: ImportPlanCreate): Promise<MigrationPlanView>

  /** `ownerId`: only whoever created the plan sees it; another's is non-existent. */
  abstract load(id: string, ownerId: string): Promise<StoredPlan | null>

  abstract view(id: string, ownerId: string): Promise<MigrationPlanView | null>

  /**
   * Stores the adjusted pairing in the owner's plan, with the same cut as the
   * read. Returns the plan as `view` reads it, or `null` when it does not exist
   * for this owner in this environment.
   */
  abstract update(
    id: string,
    ownerId: string,
    patch: PlanPatch,
  ): Promise<MigrationPlanView | null>
}
