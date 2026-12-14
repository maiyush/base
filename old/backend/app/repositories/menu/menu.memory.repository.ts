import { SearchPattern } from '@lowcodejs/shared'
import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type { Menu as MenuRecord } from '@lowcodejs/shared'

import type { MenuProps } from '#domain/menu/menu.entity'
import { Menu } from '#domain/menu/menu.entity'

import type {
  MenuListCriteria,
  MenuPageCriteria,
  MenuPlacement,
  MenuSortDirection,
} from './menu.repository'
import { MenuRepository } from './menu.repository'

/**
 * `MenuRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference. The owner stays an id: there is no
 * user to load.
 */
export class MenuMemoryRepository extends MenuRepository {
  private readonly rows = new Map<string, MenuProps>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveById(id: string): Promise<Menu | null> {
    return this.entity(this.where((row) => row.id === id && !row.trashed)[0])
  }

  async findTrashedById(id: string): Promise<Menu | null> {
    return this.entity(this.where((row) => row.id === id && row.trashed)[0])
  }

  async findActiveBySlug(slug: string): Promise<Menu | null> {
    return this.entity(
      this.where((row) => row.slug === slug && !row.trashed)[0],
    )
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<Menu[]> {
    return this.entities(
      this.where((row) => ids.includes(row.id) && !row.trashed),
    )
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<Menu[]> {
    return this.entities(
      this.where((row) => ids.includes(row.id) && row.trashed),
    )
  }

  async listTrashed(): Promise<Menu[]> {
    return this.entities(this.where((row) => row.trashed))
  }

  async listActiveChildren(parent: string | null): Promise<Menu[]> {
    return this.entities(
      this.byPosition(
        this.where((row) => row.parent === parent && !row.trashed),
        'asc',
      ),
    )
  }

  async countActiveChildren(parent: string | null): Promise<number> {
    return this.where((row) => row.parent === parent && !row.trashed).length
  }

  async hasActiveChildren(id: string): Promise<boolean> {
    return (await this.countActiveChildren(id)) > 0
  }

  async descendantIds(id: string): Promise<string[]> {
    const found: string[] = []
    const pending = [id]
    while (pending.length > 0) {
      const current = pending.shift()
      for (const row of this.where((item) => item.parent === current)) {
        if (found.includes(row.id) || row.id === id) continue
        found.push(row.id)
        pending.push(row.id)
      }
    }
    return found
  }

  async parentsOfActive(): Promise<Map<string, string | null>> {
    const parents = new Map<string, string | null>()
    for (const row of this.where((item) => !item.trashed))
      parents.set(row.id, row.parent)
    return parents
  }

  async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    return this.where(
      (row) => row.slug === slug && !row.trashed && row.id !== exceptId,
    ).some(Boolean)
  }

  async create(menu: Menu): Promise<void> {
    const at = this.tick()
    this.rows.set(menu.id, {
      ...structuredClone(menu.snapshot()),
      createdAt: at,
      updatedAt: at,
    })
    this.demoteOtherInitial(menu)
  }

  async save(menu: Menu): Promise<void> {
    const current = this.rows.get(menu.id)
    if (!current) return
    this.rows.set(menu.id, {
      ...structuredClone(menu.snapshot()),
      createdAt: current.createdAt,
      updatedAt: this.tick(),
    })
    this.demoteOtherInitial(menu)
  }

  async shiftChildren(
    parent: string | null,
    from: number,
    by: number,
  ): Promise<void> {
    for (const row of this.where(
      (item) => item.parent === parent && !item.trashed && item.order >= from,
    ))
      row.order += by
  }

  async place(placements: ReadonlyArray<MenuPlacement>): Promise<void> {
    for (const placement of placements) {
      const row = this.rows.get(placement.id)
      if (!row) continue
      row.order = placement.order
      if (placement.parent !== undefined) row.parent = placement.parent
    }
  }

  async trashSubtrees(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    const targets = new Set<string>(ids)
    for (const id of ids)
      for (const descendant of await this.descendantIds(id))
        targets.add(descendant)
    return this.trashMany([...targets], at)
  }

  private async trashMany(
    ids: ReadonlyArray<string>,
    at: Date,
  ): Promise<number> {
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

  async detail(id: string): Promise<MenuRecord | null> {
    return this.view(this.rows.get(id))
  }

  async listActiveView(): Promise<MenuRecord[]> {
    return this.views(
      this.byPosition(
        this.where((row) => !row.trashed),
        'asc',
      ),
    )
  }

  async listActiveChildrenView(parent: string): Promise<MenuRecord[]> {
    return this.views(
      this.byPosition(
        this.where((row) => row.parent === parent && !row.trashed),
        'asc',
      ),
    )
  }

  async findActivePage(slug: string): Promise<MenuRecord | null> {
    return this.view(
      this.where(
        (row) =>
          row.slug === slug && row.type === MENU_ITEM_TYPE.PAGE && !row.trashed,
      )[0],
    )
  }

  async listMatching(
    criteria: MenuListCriteria,
    direction: MenuSortDirection,
  ): Promise<MenuRecord[]> {
    return this.views(this.byPosition(this.matching(criteria), direction))
  }

  async pageMatching(criteria: MenuPageCriteria): Promise<MenuRecord[]> {
    const rows = [...this.matching(criteria)].sort((a, b) =>
      this.compareBy(a, b, criteria.sort),
    )
    return this.views(rows.slice(criteria.skip, criteria.skip + criteria.limit))
  }

  async countMatching(criteria: MenuListCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async findManyByIds(ids: ReadonlyArray<string>): Promise<MenuRecord[]> {
    return this.views(this.where((row) => ids.includes(row.id)))
  }

  async namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>> {
    const names = new Map<string, string>()
    for (const row of this.where((item) => ids.includes(item.id)))
      names.set(row.id, row.name)
    return names
  }

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private where(predicate: (row: MenuProps) => boolean): MenuProps[] {
    return [...this.rows.values()].filter(predicate)
  }

  private matching(criteria: MenuListCriteria): MenuProps[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')
    return this.where((row) => {
      if (row.trashed !== criteria.trashed) return false
      if (!pattern) return true
      return pattern.test(row.name) || pattern.test(row.slug)
    })
  }

  private byPosition(
    rows: MenuProps[],
    direction: MenuSortDirection,
  ): MenuProps[] {
    return [...rows].sort((a, b) =>
      this.compareBy(a, b, { order: direction, name: 'asc' }),
    )
  }

  private compareBy(
    a: MenuProps,
    b: MenuProps,
    sort: Readonly<Record<string, MenuSortDirection>>,
  ): number {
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
  }

  private valueAt(row: MenuProps, path: string): string | number {
    const VALUES: Record<string, string | number> = {
      name: row.name,
      slug: row.slug,
      type: row.type,
      order: row.order,
      createdAt: row.createdAt?.getTime() ?? 0,
      'owner.name': row.owner ?? '',
    }
    return VALUES[path] ?? ''
  }

  private compareValues(a: string | number, b: string | number): number {
    if (typeof a === 'number' && typeof b === 'number') return a - b
    return String(a).localeCompare(String(b), 'pt', { sensitivity: 'base' })
  }

  private entity(row: MenuProps | undefined): Menu | null {
    if (!row) return null
    return Menu.restore(structuredClone(row))
  }

  private entities(rows: MenuProps[]): Menu[] {
    return rows.map((row) => Menu.restore(structuredClone(row)))
  }

  private view(row: MenuProps | undefined): MenuRecord | null {
    if (!row) return null
    const state = structuredClone(row)
    return {
      _id: state.id,
      name: state.name,
      slug: state.slug,
      type: state.type,
      table: state.table,
      parent: state.parent,
      url: state.url,
      html: state.html,
      icon: state.icon,
      owner: state.owner,
      order: state.order,
      isInitial: state.isInitial,
      extension: state.extension,
      visibility: state.visibility,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }

  private views(rows: MenuProps[]): MenuRecord[] {
    const views: MenuRecord[] = []
    for (const row of rows) {
      const view = this.view(row)
      if (view) views.push(view)
    }
    return views
  }

  private demoteOtherInitial(menu: Menu): void {
    if (!menu.snapshot().isInitial) return
    for (const row of this.where(
      (item) => item.id !== menu.id && item.isInitial,
    ))
      row.isInitial = false
  }
}
