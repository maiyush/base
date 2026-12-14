import type { Workspace } from '@lowcodejs/shared'

/**
 * The workspace as the switcher receives it. Database and storage prefix are
 * infrastructure of the installation: no screen reads them, and handing every
 * member the database name of each workspace only helps whoever already has
 * another breach.
 */
export type WorkspaceListItem = Omit<
  Workspace,
  'dataDatabase' | 'storagePrefix'
>

/**
 * Workspace read models → the response shapes of the workspace actions. Field
 * by field: a column added to the document is not published until it is
 * named here.
 */
export class WorkspacePresenter {
  /** The detail the administration actions answer (create, edit, restore). */
  static show(workspace: Workspace): Workspace {
    return {
      ...WorkspacePresenter.listItem(workspace),
      dataDatabase: workspace.dataDatabase,
      storagePrefix: workspace.storagePrefix,
    }
  }

  static listItem(workspace: Workspace): WorkspaceListItem {
    return {
      _id: workspace._id,
      name: workspace.name,
      slug: workspace.slug,
      description: workspace.description,
      logo: workspace.logo,
      isDefault: workspace.isDefault,
      owner: workspace.owner,
      trashed: workspace.trashed,
      trashedAt: workspace.trashedAt,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    }
  }
}
