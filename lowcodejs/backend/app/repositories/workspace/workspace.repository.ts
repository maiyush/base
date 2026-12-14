import type { Workspace as WorkspaceRecord } from '@lowcodejs/shared'

import type {
  Workspace,
  WorkspaceCreateInput,
} from '#domain/workspace/workspace.entity'

/** A new workspace, without the id: the repository draws it. */
export type WorkspaceOpening = Omit<WorkspaceCreateInput, 'id'>

/**
 * The workspaces of the installation (`domain.md` §5). `Workspace` is not a
 * scoped model (a workspace does not belong to another), so every method reads
 * across the planes. Writing paths take and return the `Workspace` entity;
 * detail and listing return the response shape (`WorkspaceRecord`, with the logo
 * loaded) straight from the query. "Active" leaves the trash out.
 */
export abstract class WorkspaceRepository {
  /**
   * Inserts a new workspace born by `Workspace.create`. It takes the opening,
   * and not the entity, because the `WorkspaceService` provisions it and a
   * service does not import the domain (`architecture.md` §2).
   */
  abstract open(opening: WorkspaceOpening): Promise<Workspace>

  /** The workspace of `id`, trash included. */
  abstract findById(id: string): Promise<Workspace | null>

  abstract findActiveById(id: string): Promise<Workspace | null>

  abstract findTrashedById(id: string): Promise<Workspace | null>

  /** The holder of the slug, trash included: a trashed workspace keeps it. */
  abstract findBySlug(slug: string): Promise<Workspace | null>

  /**
   * The default workspace, trash included: the default is not archivable, but
   * a document marked by hand still holds the unique partial index.
   */
  abstract findDefault(): Promise<Workspace | null>

  abstract findActiveDefault(): Promise<Workspace | null>

  abstract listActive(): Promise<Workspace[]>

  /** Every slug in use, trash included. */
  abstract slugs(): Promise<string[]>

  /**
   * Writes the workspace's state; the entity as written, or `null` when the
   * document is gone.
   */
  abstract save(workspace: Workspace): Promise<Workspace | null>

  /** Deletes the document for good. */
  abstract delete(id: string): Promise<void>

  /**
   * Deletes, in every collection scoped to a workspace, what belongs to this
   * one (the purge of a trashed workspace). By the model registry: a new
   * scoped model joins without anyone listing it here. The id matches in
   * both forms, text and `ObjectId`.
   */
  abstract purgeScopedData(id: string): Promise<void>

  /** The workspace as a response shows it, trash included. */
  abstract detail(id: string): Promise<WorkspaceRecord | null>

  abstract activeDetail(id: string): Promise<WorkspaceRecord | null>

  abstract activeDetailBySlug(slug: string): Promise<WorkspaceRecord | null>

  /** Live or trashed workspaces, by name. */
  abstract listByName(trashed: boolean): Promise<WorkspaceRecord[]>

  /** The live workspaces among `ids`, by name. */
  abstract listActiveByName(
    ids: ReadonlyArray<string>,
  ): Promise<WorkspaceRecord[]>
}
