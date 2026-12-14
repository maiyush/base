import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { PgIdentifier } from '#core/pg-identifier'
import type { WorkspaceScopeInput } from '#core/tenant-scope'

import type {
  WorkspaceArchiveError,
  WorkspaceNotTrashedError,
  WorkspacePurgeError,
  WorkspaceSlugError,
} from './workspace.errors'

export type WorkspaceProps = {
  readonly id: string
  name: string
  readonly slug: string
  description: string | null
  readonly dataDatabase: string
  readonly storagePrefix: string
  isDefault: boolean
  readonly owner: string
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new workspace is born with; where its data lives is derived here. */
export type WorkspaceCreateInput = {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly description: string | null
  readonly owner: string
  readonly isDefault: boolean
  /** The installation's data database (`DB_DATA_DATABASE`). */
  readonly installationDatabase: string
}

/** Fields an edit replaces as they come, with no rule over them. */
export type WorkspaceEdit = {
  readonly name?: string
  readonly description?: string | null
}

/**
 * A workspace (ambiente): one client of the installation, with its own data
 * database and its own storage prefix. The rules that protect the record live
 * here; persistence is the `WorkspaceRepository`, and what spans the groups and
 * the memberships is the `WorkspaceService`.
 */
export class Workspace {
  private constructor(private readonly props: WorkspaceProps) {}

  /**
   * The **default** workspace adopts the installation's data database and the
   * empty storage prefix: it is the installation itself, so converting an
   * existing one moves no collection and no file (migration 36), and a new
   * installation ends up with the same shape. The condition is `isDefault`, not
   * a reserved slug: tying it to the name `default` was the trap of an earlier
   * round, where a client named "default" got the whole installation's
   * database and `_storage/`.
   *
   * Mongo and Postgres stop at 63 bytes (Postgres truncates silently: two long
   * slugs would land in the same schema). A slug goes up to 80, so a name that
   * overflows takes the deterministic hash suffix of `pgName`. The prefix keeps
   * one client from overwriting another's file: the file name is random and has
   * no collision check.
   */
  static create(input: WorkspaceCreateInput): Workspace {
    let dataDatabase = input.installationDatabase
    let storagePrefix = ''
    if (!input.isDefault) {
      dataDatabase = PgIdentifier.fit(
        `${input.installationDatabase}_${input.slug.replace(/-/g, '_')}`,
      )
      storagePrefix = `${input.slug}/`
    }

    return new Workspace({
      id: input.id,
      name: input.name,
      slug: input.slug,
      description: input.description,
      dataDatabase,
      storagePrefix,
      isDefault: input.isDefault,
      owner: input.owner,
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: WorkspaceProps): Workspace {
    return new Workspace({ ...props })
  }

  /**
   * `slug`, `dataDatabase` and `storagePrefix` are not editable by
   * construction: changing any of them would orphan the collections and the
   * files already written.
   */
  edit(changes: WorkspaceEdit): void {
    if (changes.name !== undefined) this.props.name = changes.name
    if (changes.description !== undefined)
      this.props.description = changes.description
  }

  /**
   * Why this workspace's slug cannot be taken by a new one. A trashed
   * workspace keeps holding it on purpose: the slug derives the database name
   * and the file prefix, which the trash does **not** delete, so freeing it
   * would hand the old collections and files to the new workspace.
   */
  slugConflict(): WorkspaceSlugError {
    if (this.props.trashed) return { code: 'WORKSPACE_SLUG_TRASHED' }
    return { code: 'WORKSPACE_SLUG_TAKEN' }
  }

  /**
   * The default workspace is the converted installation and where the sign-in
   * lands: without it every account would fall into a plane only the instance
   * MASTER reaches. There is no "last workspace" guard besides this one: the
   * default always exists.
   */
  archive(at: Date): Either<WorkspaceArchiveError, Workspace> {
    if (this.props.trashed) return left({ code: 'WORKSPACE_ALREADY_TRASHED' })
    if (this.props.isDefault) return left({ code: 'WORKSPACE_IS_DEFAULT' })

    this.props.trashed = true
    this.props.trashedAt = at
    return right(this)
  }

  /**
   * The instant the archive happened: it separates the memberships the archive
   * carried from the ones removed before it. Without a stored instant, every
   * trashed membership counts as carried.
   */
  archivedSince(): Date {
    return this.props.trashedAt ?? new Date(0)
  }

  /**
   * Back only from the trash. The slug was never freed, so there is nothing
   * else to check.
   */
  restoreFromTrash(): Either<WorkspaceNotTrashedError, Workspace> {
    if (!this.props.trashed) return left({ code: 'WORKSPACE_NOT_TRASHED' })

    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /**
   * Deleting for good takes two steps on purpose (the trash is the point of
   * regret), and never the default workspace: it uses the installation's
   * database and storage, and deleting it would take everyone's data along.
   */
  ensurePurgeable(
    installationDatabase: string,
  ): Either<WorkspacePurgeError, Workspace> {
    if (!this.props.trashed) return left({ code: 'WORKSPACE_NOT_TRASHED' })
    if (
      this.props.isDefault ||
      this.props.dataDatabase === installationDatabase
    )
      return left({ code: 'WORKSPACE_IS_DEFAULT' })
    return right(this)
  }

  /** Exactly one per installation: the repository writes the old one first. */
  markDefault(): void {
    this.props.isDefault = true
  }

  unmarkDefault(): void {
    this.props.isDefault = false
  }

  /** The data plane of the workspace, as the tenant scope enters it. */
  plane(): WorkspaceScopeInput {
    return {
      _id: this.props.id,
      dataDatabase: this.props.dataDatabase,
      storagePrefix: this.props.storagePrefix,
    }
  }

  get id(): string {
    return this.props.id
  }

  get slug(): string {
    return this.props.slug
  }

  get dataDatabase(): string {
    return this.props.dataDatabase
  }

  get isDefault(): boolean {
    return this.props.isDefault
  }

  snapshot(): Readonly<WorkspaceProps> {
    return { ...this.props }
  }
}
