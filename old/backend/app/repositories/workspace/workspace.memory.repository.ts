import type { Workspace as WorkspaceRecord } from '@lowcodejs/shared'

import type { WorkspaceProps } from '#domain/workspace/workspace.entity'
import { Workspace } from '#domain/workspace/workspace.entity'

import type { WorkspaceOpening } from './workspace.repository'
import { WorkspaceRepository } from './workspace.repository'

/**
 * `WorkspaceRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference. There is no storage to load the logo
 * from: the views carry `logo: null`. A spec may start it with stored rows,
 * written as they are, without the entity's rules.
 */
export class WorkspaceMemoryRepository extends WorkspaceRepository {
  private readonly rows = new Map<string, WorkspaceProps>()
  private sequence = 0

  constructor(stored: ReadonlyArray<WorkspaceProps> = []) {
    super()
    for (const row of stored) this.rows.set(row.id, structuredClone(row))
  }

  async open(opening: WorkspaceOpening): Promise<Workspace> {
    this.sequence += 1
    const workspace = Workspace.create({
      ...opening,
      id: this.sequence.toString(16).padStart(24, '0'),
    })
    const rows = [...this.rows.values()]
    if (rows.some((row) => row.slug === opening.slug))
      throw new Error('E11000 duplicate key: slug')
    if (opening.isDefault && rows.some((row) => row.isDefault))
      throw new Error('E11000 duplicate key: isDefault')
    const now = new Date()
    this.rows.set(workspace.id, {
      ...structuredClone(workspace.snapshot()),
      createdAt: now,
      updatedAt: now,
    })
    return this.restored(workspace.id)
  }

  async findById(id: string): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.id === id))
  }

  async findActiveById(id: string): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.id === id && !row.trashed))
  }

  async findTrashedById(id: string): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.id === id && row.trashed))
  }

  async findBySlug(slug: string): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.slug === slug))
  }

  async findDefault(): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.isDefault))
  }

  async findActiveDefault(): Promise<Workspace | null> {
    return this.entity(this.find((row) => row.isDefault && !row.trashed))
  }

  async listActive(): Promise<Workspace[]> {
    return [...this.rows.values()]
      .filter((row) => !row.trashed)
      .map((row) => Workspace.restore(structuredClone(row)))
  }

  async slugs(): Promise<string[]> {
    return [...this.rows.values()].map((row) => row.slug)
  }

  /**
   * Like the unique indexes of the collection, a second slug or a second
   * default is refused: that is why `set-default` writes the old one first.
   */
  async save(workspace: Workspace): Promise<Workspace | null> {
    const stored = this.rows.get(workspace.id)
    if (!stored) return null
    const state = workspace.snapshot()
    if (
      state.isDefault &&
      [...this.rows.values()].some(
        (row) => row.isDefault && row.id !== workspace.id,
      )
    )
      throw new Error('E11000 duplicate key: isDefault')
    this.rows.set(workspace.id, {
      ...stored,
      name: state.name,
      description: state.description,
      isDefault: state.isDefault,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      updatedAt: new Date(),
    })
    return this.restored(workspace.id)
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  /** The ids whose scoped data was purged, in order: memory keeps no other collection. */
  readonly purged: string[] = []

  async purgeScopedData(id: string): Promise<void> {
    this.purged.push(id)
  }

  async detail(id: string): Promise<WorkspaceRecord | null> {
    return this.view(this.find((row) => row.id === id))
  }

  async activeDetail(id: string): Promise<WorkspaceRecord | null> {
    return this.view(this.find((row) => row.id === id && !row.trashed))
  }

  async activeDetailBySlug(slug: string): Promise<WorkspaceRecord | null> {
    return this.view(this.find((row) => row.slug === slug && !row.trashed))
  }

  async listByName(trashed: boolean): Promise<WorkspaceRecord[]> {
    return this.byName((row) => row.trashed === trashed)
  }

  async listActiveByName(
    ids: ReadonlyArray<string>,
  ): Promise<WorkspaceRecord[]> {
    return this.byName((row) => ids.includes(row.id) && !row.trashed)
  }

  private find(
    predicate: (row: WorkspaceProps) => boolean,
  ): WorkspaceProps | undefined {
    return [...this.rows.values()].find(predicate)
  }

  /** By name as the `pt` collation of strength 2 sorts it (case aside). */
  private byName(
    predicate: (row: WorkspaceProps) => boolean,
  ): WorkspaceRecord[] {
    return [...this.rows.values()]
      .filter(predicate)
      .sort((a, b) =>
        a.name.localeCompare(b.name, 'pt', {
          sensitivity: 'accent',
          numeric: true,
        }),
      )
      .flatMap((row) => {
        const view = this.view(row)
        if (!view) return []
        return [view]
      })
  }

  private restored(id: string): Workspace {
    const row = this.rows.get(id)
    if (!row) throw new Error('Workspace: insert sem leitura')
    return Workspace.restore(structuredClone(row))
  }

  private entity(row: WorkspaceProps | undefined): Workspace | null {
    if (!row) return null
    return Workspace.restore(structuredClone(row))
  }

  private view(row: WorkspaceProps | undefined): WorkspaceRecord | null {
    if (!row) return null
    const state = structuredClone(row)
    return {
      _id: state.id,
      name: state.name,
      slug: state.slug,
      description: state.description,
      logo: null,
      dataDatabase: state.dataDatabase,
      storagePrefix: state.storagePrefix,
      isDefault: state.isDefault,
      owner: state.owner,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }
}
