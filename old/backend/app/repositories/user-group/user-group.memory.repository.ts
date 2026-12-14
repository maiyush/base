import { SearchPattern } from '@lowcodejs/shared'
import { ROLE } from '@lowcodejs/shared'
import type { Group, Merge } from '@lowcodejs/shared'

import { TenantScope } from '#core/tenant-scope'
import type {
  UserGroupHierarchy,
  UserGroupProps,
} from '#domain/user-group/user-group.entity'
import { UserGroup } from '#domain/user-group/user-group.entity'
import type { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'

import type {
  SystemGroupAlignment,
  SystemGroupDefaults,
  SystemGroupGrant,
  UserGroupListCriteria,
  UserGroupPageCriteria,
  UserGroupSortDirection,
} from './user-group.repository'
import { UserGroupRepository } from './user-group.repository'

type Row = Merge<
  UserGroupProps,
  {
    /** The plane the group was created in (the context, as the stamp). */
    readonly workspace: string | null
    grantedByDefault: string[] | null
  }
>

/**
 * `UserGroupRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Every write and read goes through `structuredClone`, so
 * a spec never changes the "database" by reference. There is no plane filter:
 * every group is visible, and only the methods that name a workspace compare
 * it. The permissions of a response come from the catalog it is built with.
 */
export class UserGroupMemoryRepository extends UserGroupRepository {
  private readonly rows = new Map<string, Row>()
  private sequence = 0
  private clock = 0

  /** `catalog` loads the permissions of a response, as the Mongo one does. */
  constructor(private readonly catalog: PermissionMemoryRepository) {
    super()
  }

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveById(id: string): Promise<UserGroup | null> {
    return this.entity(this.where((row) => row.id === id && !row.trashed)[0])
  }

  async findTrashedById(id: string): Promise<UserGroup | null> {
    return this.entity(this.where((row) => row.id === id && row.trashed)[0])
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.entities(
      this.where((row) => ids.includes(row.id) && !row.trashed),
    )
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.entities(
      this.where((row) => ids.includes(row.id) && row.trashed),
    )
  }

  async listTrashed(): Promise<UserGroup[]> {
    return this.entities(this.where((row) => row.trashed))
  }

  async findActiveBySlugs(slugs: ReadonlyArray<string>): Promise<UserGroup[]> {
    return this.entities(
      this.where((row) => slugs.includes(row.slug) && !row.trashed),
    )
  }

  async hierarchyOfActive(): Promise<UserGroupHierarchy> {
    return new Map(
      this.where((row) => !row.trashed).map((row) => [
        row.id,
        [...row.encompasses],
      ]),
    )
  }

  async slugInUse(slug: string): Promise<boolean> {
    return this.where((row) => row.slug === slug).length > 0
  }

  async activeSlugTaken(slug: string): Promise<boolean> {
    return this.where((row) => row.slug === slug && !row.trashed).length > 0
  }

  async slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]> {
    return this.where((row) => ids.includes(row.id) && !row.trashed).map(
      (row) => row.slug,
    )
  }

  async activeIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>> {
    return new Set(
      this.where((row) => ids.includes(row.id) && !row.trashed).map(
        (row) => row.id,
      ),
    )
  }

  async findActiveIdBySlug(slug: string): Promise<string | null> {
    const [row] = this.where((item) => item.slug === slug && !item.trashed)
    return row?.id ?? null
  }

  async findIdBySlug(slug: string): Promise<string | null> {
    const [row] = this.where((item) => item.slug === slug)
    return row?.id ?? null
  }

  async existsActive(id: string): Promise<boolean> {
    return this.where((row) => row.id === id && !row.trashed).length > 0
  }

  async create(group: UserGroup): Promise<void> {
    const at = this.tick()
    this.rows.set(group.id, {
      ...structuredClone(group.snapshot()),
      workspace: TenantScope.currentWorkspaceId(),
      grantedByDefault: null,
      createdAt: at,
      updatedAt: at,
    })
  }

  async save(group: UserGroup): Promise<void> {
    const current = this.rows.get(group.id)
    if (!current) return
    this.rows.set(group.id, {
      ...structuredClone(group.snapshot()),
      slug: current.slug,
      workspace: current.workspace,
      grantedByDefault: current.grantedByDefault,
      createdAt: current.createdAt,
      updatedAt: this.tick(),
    })
  }

  async trash(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    const rows = this.where((row) => ids.includes(row.id) && !row.trashed)
    for (const row of rows) {
      row.trashed = true
      row.trashedAt = at
    }
    return rows.length
  }

  async restore(ids: ReadonlyArray<string>): Promise<number> {
    const rows = this.where((row) => ids.includes(row.id) && row.trashed)
    for (const row of rows) {
      row.trashed = false
      row.trashedAt = null
    }
    return rows.length
  }

  async delete(ids: ReadonlyArray<string>): Promise<number> {
    let deleted = 0
    for (const id of new Set(ids)) if (this.rows.delete(id)) deleted += 1
    return deleted
  }

  async dropDanglingEncompasses(ids: ReadonlyArray<string>): Promise<void> {
    const gone = ids.filter((id) => !this.rows.has(id))
    if (gone.length === 0) return
    for (const row of this.rows.values())
      row.encompasses = row.encompasses.filter((id) => !gone.includes(id))
  }

  async detail(id: string): Promise<Group | null> {
    return this.view(this.rows.get(id))
  }

  async listMatching(criteria: UserGroupListCriteria): Promise<Group[]> {
    return this.views(this.sorted(this.matching(criteria), { name: 'asc' }))
  }

  async pageMatching(criteria: UserGroupPageCriteria): Promise<Group[]> {
    const rows = this.sorted(this.matching(criteria), criteria.sort)
    return this.views(rows.slice(criteria.skip, criteria.skip + criteria.limit))
  }

  async countMatching(criteria: UserGroupListCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async listActiveView(): Promise<Group[]> {
    return this.views(
      this.sorted(
        this.where((row) => !row.trashed),
        { name: 'asc' },
      ),
    )
  }

  async findManyByIds(ids: ReadonlyArray<string>): Promise<Group[]> {
    return this.views(this.where((row) => ids.includes(row.id)))
  }

  async findActiveByReferences(
    references: ReadonlyArray<string>,
  ): Promise<Group[]> {
    const values = references
      .map((reference) => reference.trim().toLowerCase())
      .filter((reference) => reference.length > 0)
    if (values.length === 0) return []
    return this.views(
      this.where(
        (row) =>
          !row.trashed &&
          (values.includes(row.id) ||
            values.includes(row.name.toLowerCase()) ||
            values.includes(row.slug.toLowerCase())),
      ),
    )
  }

  async listActiveInWorkspace(
    workspaceId: string,
    ids?: ReadonlyArray<string>,
  ): Promise<Group[]> {
    return this.views(
      this.sorted(
        this.where(
          (row) =>
            row.workspace === workspaceId &&
            !row.trashed &&
            (!ids || ids.includes(row.id)),
        ),
        { name: 'asc' },
      ),
    )
  }

  async findActiveIdInWorkspace(
    workspaceId: string,
    slug: string,
  ): Promise<string | null> {
    const [row] = this.where(
      (item) =>
        item.workspace === workspaceId && item.slug === slug && !item.trashed,
    )
    return row?.id ?? null
  }

  async provisionSystemGroup(
    slug: string,
    defaults: SystemGroupDefaults,
  ): Promise<void> {
    const [current] = this.where((row) => row.slug === slug)
    if (current) {
      current.name = defaults.name
      current.description = defaults.description
      return
    }
    const id = this.nextId()
    const at = this.tick()
    this.rows.set(id, {
      id,
      name: defaults.name,
      slug,
      description: defaults.description,
      permissions: [...defaults.permissions],
      encompasses: [],
      trashed: false,
      trashedAt: null,
      createdAt: at,
      updatedAt: at,
      workspace: TenantScope.currentWorkspaceId(),
      grantedByDefault: [...defaults.permissions],
    })
  }

  async systemGroupGrants(
    slugs: ReadonlyArray<string>,
  ): Promise<SystemGroupGrant[]> {
    return this.where((row) => slugs.includes(row.slug)).map((row) => {
      let grantedByDefault: Set<string> | null = null
      if (row.grantedByDefault) grantedByDefault = new Set(row.grantedByDefault)
      return { id: row.id, slug: row.slug, grantedByDefault }
    })
  }

  async alignSystemGroup(
    slug: string,
    alignment: SystemGroupAlignment,
  ): Promise<void> {
    const [row] = this.where((item) => item.slug === slug)
    if (!row) return
    row.encompasses = [...alignment.encompasses]
    row.permissions = [...new Set([...row.permissions, ...alignment.grant])]
    row.grantedByDefault = [
      ...new Set([...(row.grantedByDefault ?? []), ...alignment.defaults]),
    ]
  }

  async listBySlugs(slugs: ReadonlyArray<string>): Promise<Group[]> {
    return this.views(this.where((row) => slugs.includes(row.slug)))
  }

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private where(predicate: (row: Row) => boolean): Row[] {
    return [...this.rows.values()].filter(predicate)
  }

  private matching(criteria: UserGroupListCriteria): Row[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')
    return this.where((row) => {
      if (row.trashed !== criteria.trashed) return false
      if (criteria.hideMaster && row.slug === ROLE.MASTER) return false
      if (!pattern) return true
      return pattern.test(row.name) || pattern.test(row.description ?? '')
    })
  }

  private sorted(
    rows: Row[],
    sort: Readonly<Record<string, UserGroupSortDirection>>,
  ): Row[] {
    return [...rows].sort((a, b) => {
      for (const [path, direction] of Object.entries(sort)) {
        const result = this.compareValues(
          this.valueAt(a, path),
          this.valueAt(b, path),
        )
        if (result === 0) continue
        if (direction === 'desc') return -result
        return result
      }
      return 0
    })
  }

  private valueAt(row: Row, path: string): string | number {
    const VALUES: Record<string, string | number> = {
      _id: row.id,
      name: row.name,
      description: row.description ?? '',
      createdAt: row.createdAt?.getTime() ?? 0,
    }
    return VALUES[path] ?? ''
  }

  /** Case-insensitive and numeric, like the text collation of the listing. */
  private compareValues(a: string | number, b: string | number): number {
    if (typeof a === 'number' && typeof b === 'number') return a - b
    return String(a).localeCompare(String(b), 'pt', {
      sensitivity: 'accent',
      numeric: true,
    })
  }

  private entity(row: Row | undefined): UserGroup | null {
    if (!row) return null
    return this.restored(row)
  }

  private entities(rows: Row[]): UserGroup[] {
    return rows.map((row) => this.restored(row))
  }

  private restored(row: Row): UserGroup {
    const state = structuredClone(row)
    return UserGroup.restore({
      id: state.id,
      name: state.name,
      slug: state.slug,
      description: state.description,
      permissions: state.permissions,
      encompasses: state.encompasses,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
    })
  }

  private view(row: Row | undefined): Group | null {
    if (!row) return null
    const state = structuredClone(row)
    return {
      _id: state.id,
      name: state.name,
      slug: state.slug,
      description: state.description,
      permissions: this.catalog.viewsOf(state.permissions),
      encompasses: state.encompasses,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }

  private views(rows: Row[]): Group[] {
    const views: Group[] = []
    for (const row of rows) {
      const view = this.view(row)
      if (view) views.push(view)
    }
    return views
  }
}
