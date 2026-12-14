import type { UserMetadataGroup as UserMetadataGroupRecord } from '@lowcodejs/shared'

import type { UserMetadataGroupProps } from '#domain/user-metadata-group/user-metadata-group.entity'
import { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'

import { UserMetadataGroupRepository } from './user-metadata-group.repository'

/**
 * `UserMetadataGroupRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Every write and read goes through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class UserMetadataGroupMemoryRepository extends UserMetadataGroupRepository {
  private readonly rows = new Map<string, UserMetadataGroupProps>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  /** Puts a stored group straight in, as a spec's starting state. */
  seed(props: UserMetadataGroupProps): void {
    this.rows.set(props.id, structuredClone(props))
  }

  async findActiveById(id: string): Promise<UserMetadataGroup | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return UserMetadataGroup.restore(structuredClone(row))
  }

  async listActive(): Promise<UserMetadataGroup[]> {
    return [...this.rows.values()]
      .filter((row) => !row.trashed)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'pt'))
      .map((row) => UserMetadataGroup.restore(structuredClone(row)))
  }

  async detail(id: string): Promise<UserMetadataGroupRecord | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return this.view(row)
  }

  async listActiveView(): Promise<UserMetadataGroupRecord[]> {
    return (await this.listActive()).map((group) => this.view(group.snapshot()))
  }

  async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    return [...this.rows.values()].some(
      (row) => row.slug === slug && !row.trashed && row.id !== exceptId,
    )
  }

  async create(group: UserMetadataGroup): Promise<void> {
    const at = this.tick()
    this.rows.set(group.id, {
      ...structuredClone(group.snapshot()),
      createdAt: at,
      updatedAt: at,
    })
  }

  async save(group: UserMetadataGroup): Promise<void> {
    const current = this.rows.get(group.id)
    if (!current) return
    this.rows.set(group.id, {
      ...structuredClone(group.snapshot()),
      createdAt: current.createdAt,
      updatedAt: this.tick(),
    })
  }

  private view(row: UserMetadataGroupProps): UserMetadataGroupRecord {
    const state = structuredClone(row)
    return {
      _id: state.id,
      slug: state.slug,
      name: state.name,
      description: state.description,
      order: state.order,
      active: state.active,
      fields: state.fields,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }

  /** A strictly growing instant, so a spec can tell the writes apart. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.clock))
  }
}
