import { TOKEN_STATUS } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'

import type {
  ValidationTokenProps,
  ValidationTokenPurpose,
} from '#domain/validation-token/validation-token.entity'
import { ValidationToken } from '#domain/validation-token/validation-token.entity'

import type {
  ValidationTokenCodeCriteria,
  ValidationTokenSpendCriteria,
} from './validation-token.repository'
import { ValidationTokenRepository } from './validation-token.repository'

/** A stored code: the entity's state plus the trash flag the lookups honor. */
type StoredToken = Merge<ValidationTokenProps, { trashed: boolean }>

/**
 * `ValidationTokenRepository` over a `Map`, for the unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`; a write moves
 * `updatedAt`, as on the driver.
 */
export class ValidationTokenMemoryRepository extends ValidationTokenRepository {
  private readonly rows = new Map<string, StoredToken>()
  private sequence = 0

  /** The instant the next write is stamped with; a spec moves it. */
  constructor(private now: Date = new Date(Date.UTC(2026, 0, 1))) {
    super()
  }

  /** Moves the clock the stamps come from. */
  at(now: Date): void {
    this.now = now
  }

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async create(token: ValidationToken): Promise<void> {
    const at = new Date(this.now)
    this.rows.set(token.id, {
      ...structuredClone(token.snapshot()),
      createdAt: at,
      updatedAt: at,
      trashed: false,
    })
  }

  /** How many codes of the account are still `REQUESTED` for the purpose (a spec reads it). */
  requestedCount(user: string, purpose: ValidationTokenPurpose): number {
    return [...this.rows.values()].filter(
      (row) =>
        row.user === user &&
        row.purpose === purpose &&
        row.status === TOKEN_STATUS.REQUESTED,
    ).length
  }

  async findByCode(
    criteria: ValidationTokenCodeCriteria,
  ): Promise<ValidationToken | null> {
    const row = [...this.rows.values()].find(
      (item) =>
        item.user === criteria.user &&
        item.code === criteria.code &&
        item.purpose === criteria.purpose &&
        !item.trashed,
    )
    if (!row) return null
    return this.toEntity(row)
  }

  async save(token: ValidationToken): Promise<void> {
    this.update(token.id, token.snapshot().status)
  }

  async expireRequested(
    user: string,
    purpose: ValidationTokenPurpose,
  ): Promise<void> {
    for (const row of this.rows.values()) {
      if (row.user !== user || row.purpose !== purpose) continue
      if (row.status !== TOKEN_STATUS.REQUESTED) continue
      this.update(row.id, TOKEN_STATUS.EXPIRED)
    }
  }

  async claim(token: ValidationToken): Promise<boolean> {
    const row = this.rows.get(token.id)
    if (!row || row.status !== TOKEN_STATUS.REQUESTED) return false
    this.update(token.id, token.snapshot().status)
    return true
  }

  async spendValidated(
    criteria: ValidationTokenSpendCriteria,
  ): Promise<boolean> {
    const [latest] = [...this.rows.values()]
      .filter(
        (row) =>
          row.user === criteria.user &&
          row.purpose === criteria.purpose &&
          row.status === TOKEN_STATUS.VALIDATED &&
          !row.trashed &&
          row.updatedAt !== null &&
          row.updatedAt >= criteria.validatedSince,
      )
      .sort((a, b) => this.stampOf(b) - this.stampOf(a))
    if (!latest) return false
    this.update(latest.id, TOKEN_STATUS.EXPIRED)
    return true
  }

  private stampOf(row: StoredToken): number {
    if (!row.updatedAt) return 0
    return row.updatedAt.getTime()
  }

  private update(id: string, status: StoredToken['status']): void {
    const row = this.rows.get(id)
    if (!row) return
    this.rows.set(id, { ...row, status, updatedAt: new Date(this.now) })
  }

  private toEntity(row: StoredToken): ValidationToken {
    const copy = structuredClone(row)
    return ValidationToken.restore({
      id: copy.id,
      user: copy.user,
      code: copy.code,
      status: copy.status,
      purpose: copy.purpose,
      createdAt: copy.createdAt,
      updatedAt: copy.updatedAt,
    })
  }
}
