import type {
  BpmElement,
  PublishedBpmProcess,
  BpmProcess,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import { MemoryOrder } from '#repositories/shared/memory-order'

import type {
  BpmProcessDiagram,
  BpmProcessListCriteria,
  BpmProcessOwnedCriteria,
  BpmProcessPageCriteria,
} from './bpm-process.repository'
import { BpmProcessRepository } from './bpm-process.repository'

/**
 * `BpmProcessRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference. There is no user
 * collection here: the owner comes back as its id, which the published shape
 * allows.
 */
export class BpmProcessMemoryRepository extends BpmProcessRepository {
  private readonly rows = new Map<string, BpmProcess>()
  private sequence = 0
  private clock = 0

  async pageMatching(
    criteria: BpmProcessPageCriteria,
  ): Promise<PublishedBpmProcess[]> {
    return this.matching(criteria)
      .sort((a, b) =>
        MemoryOrder.compare(a, b, criteria.sort, (row, path) =>
          this.valueAt(row, path),
        ),
      )
      .slice(criteria.skip, criteria.skip + criteria.limit)
      .map((row) => structuredClone(row))
  }

  async countMatching(criteria: BpmProcessListCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async create(data: {
    title: string
    xml: string
    owner: string
  }): Promise<PublishedBpmProcess> {
    this.sequence += 1
    const row: BpmProcess = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      ...data,
      elements: [],
      createdAt: this.tick(),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
    this.rows.set(row._id, row)
    return structuredClone(row)
  }

  async findOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null> {
    return this.clone(this.owned(criteria, false))
  }

  async updateOwned(
    criteria: BpmProcessOwnedCriteria,
    patch: { title: string; xml: string },
  ): Promise<PublishedBpmProcess | null> {
    const row = this.owned(criteria, false)
    if (!row) return null
    Object.assign(row, patch, { updatedAt: this.tick() })
    return structuredClone(row)
  }

  async setTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
    trashed: boolean,
    at: Date | null,
  ): Promise<PublishedBpmProcess | null> {
    const row = this.owned(criteria, !trashed)
    if (!row) return null
    Object.assign(row, { trashed, trashedAt: at, updatedAt: this.tick() })
    return structuredClone(row)
  }

  async deleteTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null> {
    const row = this.owned(criteria, true)
    if (!row) return null
    this.rows.delete(row._id)
    return structuredClone(row)
  }

  async findOwnedDiagram(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<BpmProcessDiagram | null> {
    const row = this.owned(criteria, false)
    if (!row) return null
    return structuredClone({
      id: row._id,
      xml: row.xml,
      elements: row.elements,
    })
  }

  async saveElements(id: string, elements: BpmElement[]): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    row.elements = structuredClone(elements)
    row.updatedAt = this.tick()
  }

  private owned(
    criteria: BpmProcessOwnedCriteria,
    trashed: boolean,
  ): BpmProcess | undefined {
    const row = this.rows.get(criteria.id)
    if (!row || row.owner !== criteria.owner || row.trashed !== trashed)
      return undefined
    return row
  }

  private matching(criteria: BpmProcessListCriteria): BpmProcess[] {
    let search: RegExp | null = null
    if (criteria.search) search = new RegExp(criteria.search, 'i')
    return [...this.rows.values()].filter(
      (row) =>
        row.owner === criteria.owner &&
        row.trashed === criteria.trashed &&
        (!search || search.test(row.title)),
    )
  }

  private valueAt(row: BpmProcess, path: string): string | number {
    if (path === 'createdAt') return row.createdAt.getTime()
    return row.title.toLocaleLowerCase()
  }

  private clone(row: BpmProcess | undefined): PublishedBpmProcess | null {
    if (!row) return null
    return structuredClone(row)
  }

  /** A strictly increasing instant: two writes never share a `createdAt`. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000)
  }
}
