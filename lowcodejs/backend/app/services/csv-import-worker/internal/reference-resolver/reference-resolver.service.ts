import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Message } from '#core/i18n'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import WorkspaceService from '#services/workspace/workspace.service'

/**
 * What a USER/USER_GROUP cell became: the ids that matched and, for each
 * part that did not match, the reason — which becomes a row error in the import.
 */
export type ReferenceResolution = {
  ids: string[]
  problems: Message[]
}

/** Resolves the cell ("Ana; bia@x.com") into user or group ids. */
export type ReferenceResolver = (raw: string) => ReferenceResolution

/**
 * The mapping of a column. `exact` are the unique keys (id, e-mail, slug);
 * `byName` is the name, which is not unique: a name two entities dispute stays
 * `null`, to become an error and not a guess.
 */
type Lookup = {
  exact: Map<string, string>
  byName: Map<string, string | null>
}

type Kind = typeof FIELD_TYPE.USER | typeof FIELD_TYPE.USER_GROUP

/** The messages of each type, by the field type key. */
const MESSAGES: Readonly<
  Record<
    Kind,
    {
      readonly notFound: (value: string) => Message
      readonly ambiguous: (value: string) => Message
    }
  >
> = {
  [FIELD_TYPE.USER]: {
    notFound: (value) => ({
      key: 'row.job_user_reference_not_found',
      params: { value },
    }),
    ambiguous: (value) => ({
      key: 'row.job_user_reference_ambiguous',
      params: { value },
    }),
  },
  [FIELD_TYPE.USER_GROUP]: {
    notFound: (value) => ({
      key: 'row.job_group_reference_not_found',
      params: { value },
    }),
    ambiguous: (value) => ({
      key: 'row.job_group_reference_ambiguous',
      params: { value },
    }),
  },
}

/**
 * Precomputes, per CSV column, the mapping of USER columns (user e-mail or
 * name) and USER_GROUP (group name or slug). The export writes the name, and
 * the import needs to accept the same — before, the column was silently ignored.
 *
 * One query per column, before the row loop, through the User and
 * UserGroup facades. A user only matches among the environment members (the same cut as the
 * user selector); a group only matches in the current plan.
 */
@Service()
export default class ReferenceResolverService {
  constructor(
    private readonly users: UserRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly workspace: WorkspaceService,
  ) {}

  private key(value: string): string {
    return value.trim().toLocaleLowerCase('pt-BR')
  }

  /**
   * The parts of a reference cell: `"Ana; bia@x.com"` ->
   * `["Ana", "bia@x.com"]`. The same cut applies to the
   * relationship columns (`relationship-resolver`).
   */
  cellParts(raw: string): string[] {
    return raw
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
  }

  private collect(
    col: string,
    csvRows: Array<Record<string, string>>,
  ): string[] {
    const unique = new Set<string>()
    for (const row of csvRows) {
      for (const part of this.cellParts(row[col] ?? '')) unique.add(part)
    }
    return [...unique]
  }

  private emptyLookup(): Lookup {
    return { exact: new Map(), byName: new Map() }
  }

  private registerName(lookup: Lookup, name: string, id: string): void {
    const key = this.key(name)
    const current = lookup.byName.get(key)
    if (current === undefined) {
      lookup.byName.set(key, id)
      return
    }
    if (current !== id) lookup.byName.set(key, null)
  }

  private resolver(lookup: Lookup, kind: Kind): ReferenceResolver {
    return (raw: string): ReferenceResolution => {
      const ids: string[] = []
      const problems: Message[] = []
      for (const part of this.cellParts(raw)) {
        const key = this.key(part)
        // A unique key beats the name: "ana@x.com" never gets ambiguous because
        // another account is called that.
        const id = lookup.exact.get(key) ?? lookup.byName.get(key)
        if (id === undefined) {
          problems.push(MESSAGES[kind].notFound(part))
          continue
        }
        if (id === null) {
          problems.push(MESSAGES[kind].ambiguous(part))
          continue
        }
        if (!ids.includes(id)) ids.push(id)
      }
      return { ids, problems }
    }
  }

  private async userLookup(values: string[]): Promise<Lookup> {
    const lookup = this.emptyLookup()
    if (values.length === 0) return lookup

    // The user selector cut: the environment members. In the
    // installation plan (`null`) there is no cut.
    const members = await this.workspace.currentPlaneMemberIds()
    const users = await this.users.findActiveByReferences(values, members)

    for (const user of users) {
      lookup.exact.set(this.key(user._id), user._id)
      lookup.exact.set(this.key(user.email), user._id)
      this.registerName(lookup, user.name, user._id)
    }
    return lookup
  }

  private async groupLookup(values: string[]): Promise<Lookup> {
    const lookup = this.emptyLookup()
    if (values.length === 0) return lookup

    const groups = await this.userGroups.findActiveByReferences(values)
    for (const group of groups) {
      lookup.exact.set(this.key(group._id), group._id)
      lookup.exact.set(this.key(group.slug), group._id)
      this.registerName(lookup, group.name, group._id)
    }
    return lookup
  }

  async build(
    csvRows: Array<Record<string, string>>,
    fieldMap: Map<string, Field>,
  ): Promise<Map<string, ReferenceResolver>> {
    const resolvers = new Map<string, ReferenceResolver>()

    for (const [col, field] of fieldMap) {
      if (field.type === FIELD_TYPE.USER) {
        const lookup = await this.userLookup(this.collect(col, csvRows))
        resolvers.set(col, this.resolver(lookup, FIELD_TYPE.USER))
      }
      if (field.type === FIELD_TYPE.USER_GROUP) {
        const lookup = await this.groupLookup(this.collect(col, csvRows))
        resolvers.set(col, this.resolver(lookup, FIELD_TYPE.USER_GROUP))
      }
    }

    return resolvers
  }
}
