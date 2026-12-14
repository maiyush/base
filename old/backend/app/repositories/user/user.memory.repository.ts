import { SearchPattern } from '@lowcodejs/shared'
import { USER_STATUS } from '@lowcodejs/shared'
import type { Group, User as UserRecord } from '@lowcodejs/shared'

import { BASE_LOCALE } from '#core/i18n'
import type { UserProps, UserStatus } from '#domain/user/user.entity'
import { User } from '#domain/user/user.entity'

import type {
  UserListCriteria,
  UserLookupCriteria,
  UserLookupPageCriteria,
  UserPageCriteria,
  UserProvision,
  UserRecent,
} from './user.repository'
import { UserRepository } from './user.repository'

/**
 * What the views load from the other aggregate: the groups (with their
 * permissions). The Mongo implementation reads them from their collection;
 * here the spec hands them in, and an id outside the catalog loads as a bare
 * group with only the id.
 */
export type UserCatalog = {
  readonly groups?: ReadonlyArray<Group>
}

/**
 * `UserRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference.
 */
export class UserMemoryRepository extends UserRepository {
  private readonly rows = new Map<string, UserProps>()
  private sequence = 0
  private clock = 0

  constructor(private readonly catalog: UserCatalog = {}) {
    super()
  }

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveById(id: string): Promise<User | null> {
    return this.entity(this.live().find((row) => row.id === id))
  }

  async findTrashedById(id: string): Promise<User | null> {
    return this.entity(this.inTrash().find((row) => row.id === id))
  }

  async findActiveByEmail(email: string): Promise<User | null> {
    return this.entity(this.live().find((row) => row.email === email))
  }

  async emailTaken(
    email: string,
    exceptId?: string,
  ): Promise<'active' | 'trashed' | null> {
    const row = this.all().find(
      (item) => item.email === email && item.id !== exceptId,
    )
    if (!row) return null
    if (row.trashed) return 'trashed'
    return 'active'
  }

  async activeEmailTaken(email: string): Promise<boolean> {
    return this.live().some((row) => row.email === email)
  }

  async existsActiveByIdOrEmail(idOrEmail: string): Promise<boolean> {
    return this.live().some(
      (row) => row.id === idOrEmail || row.email === idOrEmail,
    )
  }

  async existsInGroup(groupId: string): Promise<boolean> {
    return this.live().some((row) => this.belongsTo(row, groupId))
  }

  async existsWithMainGroup(groupId: string): Promise<boolean> {
    return this.live().some((row) => row.group === groupId)
  }

  async firstIdWithMainGroup(groupId: string): Promise<string | null> {
    const [first] = this.live()
      .filter((row) => row.group === groupId)
      .sort((a, b) => this.time(a.createdAt) - this.time(b.createdAt))
    return first?.id ?? null
  }

  async findActiveIdByEmail(email: string): Promise<string | null> {
    return this.live().find((row) => row.email === email)?.id ?? null
  }

  async findActiveIdInGroup(groupId: string): Promise<string | null> {
    return this.live().find((row) => this.belongsTo(row, groupId))?.id ?? null
  }

  async existingIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>> {
    return new Set(ids.filter((id) => this.rows.has(id)))
  }

  async create(user: User): Promise<void> {
    // The unique `email_unique` index of the collection, trash included.
    if (this.all().some((row) => row.email === user.email))
      throw new Error('E11000 duplicate key: email_unique')

    const now = this.tick()
    this.rows.set(user.id, {
      ...structuredClone(user.snapshot()),
      createdAt: now,
      updatedAt: now,
    })
  }

  async save(user: User): Promise<User | null> {
    const stored = this.rows.get(user.id)
    if (!stored) return null
    this.rows.set(user.id, {
      ...structuredClone(user.snapshot()),
      createdAt: stored.createdAt,
      updatedAt: this.tick(),
    })
    return user
  }

  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id)
  }

  async endSessions(id: string): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    this.rewrite([row], (item) => ({
      ...item,
      sessionVersion: item.sessionVersion + 1,
    }))
  }

  async trash(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    return this.rewrite(
      this.live().filter((row) => ids.includes(row.id)),
      (row) => ({
        ...row,
        trashed: true,
        trashedAt: at,
        sessionVersion: row.sessionVersion + 1,
      }),
    )
  }

  async restore(ids: ReadonlyArray<string>): Promise<number> {
    return this.rewrite(
      this.inTrash().filter((row) => ids.includes(row.id)),
      (row) => ({ ...row, trashed: false, trashedAt: null }),
    )
  }

  async delete(ids: ReadonlyArray<string>): Promise<number> {
    const gone = this.inTrash().filter((row) => ids.includes(row.id))
    for (const row of gone) this.rows.delete(row.id)
    return gone.length
  }

  async changeStatus(
    ids: ReadonlyArray<string>,
    status: UserStatus,
    endSessions: boolean,
  ): Promise<number> {
    let bump = 0
    if (endSessions) bump = 1
    // `modifiedCount`: a row already in the status counts only when the
    // generation moves.
    const targets = this.live().filter(
      (row) => ids.includes(row.id) && (row.status !== status || bump > 0),
    )
    return this.rewrite(targets, (row) => ({
      ...row,
      status,
      sessionVersion: row.sessionVersion + bump,
    }))
  }

  async provision(accounts: ReadonlyArray<UserProvision>): Promise<void> {
    for (const account of accounts) {
      const existing = this.all().find((row) => row.email === account.email)
      const now = this.tick()
      let props: UserProps = {
        id: this.nextId(),
        name: account.name,
        email: account.email,
        pendingEmail: null,
        password: account.password,
        status: account.status,
        group: account.group,
        groups: [],
        notificationsEnabled: true,
        sessionVersion: 0,
        locale: BASE_LOCALE,
        metadata: {},
        trashed: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      if (existing)
        props = {
          ...existing,
          name: account.name,
          password: account.password,
          status: account.status,
          group: account.group,
          trashed: false,
          trashedAt: null,
          updatedAt: now,
        }
      this.rows.set(props.id, props)
    }
  }

  async findActiveView(id: string): Promise<UserRecord | null> {
    return this.view(this.live().find((row) => row.id === id))
  }

  async detail(id: string): Promise<UserRecord | null> {
    return this.view(this.rows.get(id))
  }

  async listActiveViews(ids: ReadonlyArray<string>): Promise<UserRecord[]> {
    return this.views(this.live().filter((row) => ids.includes(row.id)))
  }

  async listEnabledViews(ids: ReadonlyArray<string>): Promise<UserRecord[]> {
    return this.views(
      this.live().filter(
        (row) => ids.includes(row.id) && row.status === USER_STATUS.ACTIVE,
      ),
    )
  }

  async listTrashedViews(
    ids: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]> {
    return this.views(
      this.inTrash().filter((row) => ids === null || ids.includes(row.id)),
    )
  }

  async trashedIds(): Promise<string[]> {
    return this.inTrash().map((row) => row.id)
  }

  async findActiveByReferences(
    references: ReadonlyArray<string>,
    within: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]> {
    const values = [...new Set(references.map((value) => value.trim()))]
      .filter((value) => value.length > 0)
      .map((value) => value.toLowerCase())
    if (values.length === 0) return []

    return this.views(
      this.live().filter(
        (row) =>
          (within === null || within.includes(row.id)) &&
          (values.includes(row.id.toLowerCase()) ||
            values.includes(row.email.toLowerCase()) ||
            values.includes(row.name.toLowerCase())),
      ),
    )
  }

  async pageMatching(criteria: UserPageCriteria): Promise<UserRecord[]> {
    let entries = Object.entries(criteria.sort)
    if (entries.length === 0) entries = [['name', 'asc']]

    const sorted = this.matching(criteria).sort((a, b) => {
      for (const [path, direction] of entries) {
        let sign = 1
        if (direction === 'desc') sign = -1
        const order = this.sortKey(a, path).localeCompare(
          this.sortKey(b, path),
          'pt',
          { sensitivity: 'base' },
        )
        if (order !== 0) return order * sign
      }
      return a.id.localeCompare(b.id)
    })

    return this.views(
      sorted.slice(criteria.skip, criteria.skip + criteria.limit),
    )
  }

  async countMatching(criteria: UserListCriteria): Promise<number> {
    return this.matching(criteria).length
  }

  async pageLookup(criteria: UserLookupPageCriteria): Promise<UserRecord[]> {
    const sorted = this.lookupMatching(criteria).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' }),
    )
    return this.views(
      sorted.slice(criteria.skip, criteria.skip + criteria.limit),
    )
  }

  async countLookup(criteria: UserLookupCriteria): Promise<number> {
    return this.lookupMatching(criteria).length
  }

  async recentMatching(
    criteria: UserListCriteria,
    limit: number,
  ): Promise<UserRecent[]> {
    return this.matching(criteria)
      .sort((a, b) => this.time(b.createdAt) - this.time(a.createdAt))
      .slice(0, limit)
      .map((row) => ({
        _id: row.id,
        name: row.name,
        createdAt: row.createdAt ?? new Date(0),
      }))
  }

  private matching(criteria: UserListCriteria): UserProps[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')

    return this.all().filter(
      (row) =>
        row.trashed === criteria.trashed &&
        (criteria.memberIds === null || criteria.memberIds.includes(row.id)) &&
        (!criteria.status || row.status === criteria.status) &&
        (pattern === null || pattern.test(row.name) || pattern.test(row.email)),
    )
  }

  private lookupMatching(criteria: UserLookupCriteria): UserProps[] {
    let pattern: RegExp | null = null
    if (criteria.search)
      pattern = new RegExp(SearchPattern.normalize(criteria.search), 'i')

    return this.live().filter(
      (row) =>
        criteria.memberIds.includes(row.id) &&
        row.status === USER_STATUS.ACTIVE &&
        (pattern === null || pattern.test(row.name)),
    )
  }

  private sortKey(row: UserProps, path: string): string {
    const keys: Record<string, () => string> = {
      name: () => row.name,
      email: () => row.email,
      status: () => row.status,
      createdAt: () => this.time(row.createdAt).toString().padStart(16, '0'),
      'group.name': () => this.group(row.group ?? '').name,
    }
    const key = keys[path]
    if (!key) return ''
    return key()
  }

  private belongsTo(row: UserProps, groupId: string): boolean {
    return row.group === groupId || row.groups.includes(groupId)
  }

  private rewrite(
    rows: UserProps[],
    change: (row: UserProps) => UserProps,
  ): number {
    const now = this.tick()
    for (const row of rows)
      this.rows.set(row.id, { ...change(row), updatedAt: now })
    return rows.length
  }

  /** A strictly growing instant, so the creation order is the stored order. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private time(at: Date | null): number {
    if (!at) return 0
    return at.getTime()
  }

  private all(): UserProps[] {
    return [...this.rows.values()]
  }

  private live(): UserProps[] {
    return this.all().filter((row) => !row.trashed)
  }

  private inTrash(): UserProps[] {
    return this.all().filter((row) => row.trashed)
  }

  private entity(row: UserProps | undefined): User | null {
    if (!row) return null
    return User.restore(structuredClone(row))
  }

  private group(id: string): Group {
    const found = (this.catalog.groups ?? []).find((group) => group._id === id)
    if (found) return structuredClone(found)
    return {
      _id: id,
      name: '',
      slug: '',
      description: null,
      permissions: [],
      encompasses: [],
      createdAt: new Date(0),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
  }

  /** The response shape: groups from the catalog, never the hash. */
  private view(row: UserProps | undefined): UserRecord | null {
    if (!row) return null
    const state = structuredClone(row)
    return {
      _id: state.id,
      name: state.name,
      email: state.email,
      // The response never carries the hash (`hidden` in the model).
      password: '',
      status: state.status,
      group: this.group(state.group ?? ''),
      groups: state.groups.map((id) => this.group(id)),
      notificationsEnabled: state.notificationsEnabled,
      sessionVersion: state.sessionVersion,
      locale: state.locale,
      metadata: state.metadata,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }

  private views(rows: UserProps[]): UserRecord[] {
    return rows.flatMap((row) => {
      const view = this.view(row)
      if (!view) return []
      return [view]
    })
  }
}
