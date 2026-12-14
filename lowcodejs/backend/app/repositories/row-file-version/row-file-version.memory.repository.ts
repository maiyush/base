import type { RowFileVersion } from '@lowcodejs/shared'

import type {
  RowFileVersionInput,
  RowFileVersionTarget,
} from './row-file-version.repository'
import { RowFileVersionRepository } from './row-file-version.repository'

/** `RowFileVersionRepository` over a `Map`, for the use-case unit specs (`domain.md` §5.3). */
export class RowFileVersionMemoryRepository extends RowFileVersionRepository {
  private readonly versions = new Map<string, RowFileVersion>()
  private sequence = 0

  async listOf(target: RowFileVersionTarget): Promise<RowFileVersion[]> {
    return [...this.versions.values()]
      .filter((version) => this.matches(version, target))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((version) => structuredClone(version))
  }

  async findOf(
    target: RowFileVersionTarget,
    id: string,
  ): Promise<RowFileVersion | null> {
    const version = this.versions.get(id)
    if (!version || !this.matches(version, target)) return null
    return structuredClone(version)
  }

  async add(input: RowFileVersionInput): Promise<void> {
    this.sequence += 1
    const id = this.sequence.toString(16).padStart(24, '0')
    this.versions.set(id, {
      ...input,
      _id: id,
      // One millisecond apart, so the newest-first order is stable.
      createdAt: new Date(Date.now() + this.sequence),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    })
  }

  async remove(id: string): Promise<void> {
    this.versions.delete(id)
  }

  private matches(
    version: RowFileVersion,
    target: RowFileVersionTarget,
  ): boolean {
    return (
      version.table === target.table &&
      version.row === target.row &&
      version.field === target.field
    )
  }
}
