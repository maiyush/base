/**
 * Workspace and the membership that gives access to it.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Group, UserRef } from './auth.js'
import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Storage } from './storage.js'

/**
 * An isolated workspace inside the installation: its own tables, menus, groups, settings and
 * members. The user account belongs to the installation, not to the workspace; the
 * link is `WorkspaceMember`.
 */
export type Workspace = Merge<
  Base,
  {
    name: string
    slug: string
    description: string | null
    logo: Storage | null
    // Database of this workspace's dynamic collections. The **default** workspace
    // points to `DB_DATA_DATABASE`, so the existing installation moves
    // no data when converted.
    dataDatabase: string
    // Prefix of the file keys (local and S3). Empty in the default workspace for the
    // same reason: the already written files stay in place.
    storagePrefix: string
    // The installation's default workspace: the login destination and what the Setup Wizard
    // creates. Exactly one per installation, and not archivable.
    isDefault: boolean
    owner: string
  }
>

/**
 * Link between user and workspace. **It has no role field**: existing is the
 * membership, and authority comes from the capabilities of the `groups[]` closure; the
 * same mechanism that already governs the rest of the system.
 */
export type WorkspaceMember = Merge<
  Base,
  {
    workspace: string
    // The account id; only the member listing brings the lean ref (`name`,
    // `email`) in its place.
    user: UserRef | string
    // The user's groups **in this** workspace. Replaces `user.group`/`user.groups`
    // in the capability resolution; the User fields remain only to derive the
    // JWT's legacy `role`.
    groups: Group[]
    invitedBy: string | null
  }
>

/**
 * What `WorkspacePolicy.target` answers about the workspace a route names:
 * act on it, refuse with 403 (the actor sees it, as a member), or answer 404
 * like a missing workspace (the actor does not even see it).
 */
export const WORKSPACE_TARGET = {
  ALLOWED: 'ALLOWED',
  FORBIDDEN: 'FORBIDDEN',
  HIDDEN: 'HIDDEN',
} as const

export type WorkspaceTarget = ValueOf<typeof WORKSPACE_TARGET>
