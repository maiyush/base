import type { WorkspaceMember as WorkspaceMemberRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { WorkspaceMember } from '#domain/workspace-member/workspace-member.entity'
import { PERMISSION_MODEL } from '#models/permission'
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { WORKSPACE_MEMBER_MODEL } from '#models/workspace-member'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

import type { WorkspaceEnrollment } from './workspace-member.repository'
import { WorkspaceMemberRepository } from './workspace-member.repository'

/**
 * The `workspace-members` collection, with the `groups` (and each one's
 * `permissions`) loaded the way every view brings them. Private to the
 * repository (`backend-fastify.md` §4).
 */
class WorkspaceMemberDocuments extends MongoDocuments<WorkspaceMemberRecord> {
  constructor() {
    super(Database.systemDb, WORKSPACE_MEMBER_MODEL)
  }

  /**
   * The groups belong to the membership's **own** workspace, read from outside
   * it when managing members -- hence `unscoped()`. Without the opt-out the ref
   * vanishes silently and the capability closure comes out empty.
   */
  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const groups = new ScopedCollection(
      Database.systemDb,
      USER_GROUP_MODEL,
    ).unscoped()
    await RefLoader.loadRefs(docs, 'groups', groups)
    const permissions = new ScopedCollection(
      Database.systemDb,
      PERMISSION_MODEL,
    )
    await RefLoader.loadRefs(docs, 'groups.permissions', permissions)
  }
}

@Service()
export default class WorkspaceMemberMongoRepository extends WorkspaceMemberRepository {
  private readonly documents = new WorkspaceMemberDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  async enroll(enrollment: WorkspaceEnrollment): Promise<WorkspaceMember> {
    const member = WorkspaceMember.create({
      ...enrollment,
      id: new ObjectId().toHexString(),
    })
    const state = member.snapshot()
    const doc: Document = {
      _id: ObjectIds.toObjectId(state.id),
      workspace: state.workspace,
      user: state.user,
      groups: state.groups,
    }
    // Only the invite says who invited: the other links are born without it.
    if (state.invitedBy !== null) doc.invitedBy = state.invitedBy
    await this.collection().insertOne(doc)

    const created = await this.one({ _id: state.id })
    if (!created) throw new Error('WorkspaceMember: insert sem leitura')
    return created
  }

  async findOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    return this.one({ workspace: workspaceId, user: userId })
  }

  async findActiveOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    return this.one({ workspace: workspaceId, user: userId, trashed: false })
  }

  async listActiveOf(workspaceId: string): Promise<WorkspaceMember[]> {
    const docs = await this.collection()
      .find({ workspace: workspaceId, trashed: false })
      .toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  async save(member: WorkspaceMember): Promise<WorkspaceMember | null> {
    const written = await this.collection().findOneAndUpdate(
      { _id: member.id },
      { $set: this.toDocument(member) },
    )
    if (!written) return null
    return this.toEntity(written)
  }

  async detail(id: string): Promise<WorkspaceMemberRecord | null> {
    return this.documents.read({ _id: id })
  }

  async activeDetailOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberRecord | null> {
    return this.documents.read({
      workspace: workspaceId,
      user: userId,
      trashed: false,
    })
  }

  async listActiveView(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
    const documents = await this.collection()
      .find({ workspace: workspaceId, trashed: false })
      .toArray()
    // The lean account (`name`, `email`) besides the groups every view loads;
    // `trashed` only to drop the account in the trash below.
    await this.documents.hydrate(documents)
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)
    await RefLoader.loadRefs(documents, 'user', users, {
      ...USER_REF_PROJECTION,
      trashed: 1,
    })

    // A link whose account no longer exists (deleted before the delete
    // cleaned the memberships) or is in the trash is not a member: returned
    // with `user: null` it broke the Workspaces screen on the front.
    const live = documents.filter((document) => {
      const user: unknown = document.user
      if (!user || typeof user !== 'object') return false
      if ('trashed' in user && user.trashed === true) return false
      if ('trashed' in user) delete user.trashed
      return true
    })

    return this.documents.entities(live)
  }

  async activeUserIdsOf(workspaceId: string): Promise<string[]> {
    // Only `user`: this runs on every account read inside a workspace, and
    // resolving groups and permissions here would be wasted work.
    const members = await this.collection()
      .find(
        { workspace: workspaceId, trashed: false },
        { projection: { user: 1 } },
      )
      .toArray()
    return members.map((document) => String(document.user))
  }

  async activeUserIdsInGroups(
    workspaceId: string,
    groupIds: ReadonlyArray<string>,
  ): Promise<string[]> {
    const members = await this.collection()
      .find(
        {
          workspace: workspaceId,
          groups: { $in: [...groupIds] },
          trashed: false,
        },
        { projection: { user: 1 } },
      )
      .toArray()
    return members.map((member) => String(member.user))
  }

  async activeWorkspaceIdsOf(userId: string): Promise<string[]> {
    const memberships = await this.collection()
      .find({ user: userId, trashed: false })
      .toArray()
    return memberships.map((member) => String(member.workspace))
  }

  async isActiveMember(userId: string, workspaceId: string): Promise<boolean> {
    // Without the plane: the workspace asked about may not be the request's.
    const count = await this.collection()
      .unscoped()
      .countDocuments(
        { user: userId, workspace: workspaceId, trashed: false },
        { limit: 1 },
      )
    return count > 0
  }

  async isActiveMemberElsewhere(
    userId: string,
    workspaceId: string,
  ): Promise<boolean> {
    // Without the plane: the question is about the other workspaces.
    const count = await this.collection()
      .unscoped()
      .countDocuments(
        { user: userId, workspace: { $ne: workspaceId }, trashed: false },
        { limit: 1 },
      )
    return count > 0
  }

  async groupHasActiveMembers(groupId: string): Promise<boolean> {
    // Without the plane: a group id is unique already, and the group of a
    // workspace only shows up in its memberships.
    const count = await this.collection()
      .unscoped()
      .countDocuments({ groups: groupId, trashed: false }, { limit: 1 })
    return count > 0
  }

  async archiveAllOf(workspaceId: string, at: Date): Promise<void> {
    await this.collection().updateMany(
      { workspace: workspaceId, trashed: false },
      { $set: { trashed: true, trashedAt: at } },
    )
  }

  async restoreArchivedOf(workspaceId: string, since: Date): Promise<void> {
    await this.collection().updateMany(
      { workspace: workspaceId, trashed: true, trashedAt: { $gte: since } },
      { $set: { trashed: false, trashedAt: null } },
    )
  }

  async deleteAllOf(workspaceId: string): Promise<void> {
    // The id in both forms, string and ObjectId, like the purge of the other
    // collections of the workspace.
    await this.collection().deleteMany({
      workspace: { $in: [workspaceId, new ObjectId(workspaceId)] },
    })
  }

  async deleteOfUsers(userIds: ReadonlyArray<string>): Promise<void> {
    await this.collection().deleteMany({ user: { $in: [...userIds] } })
  }

  private async one(filter: Document): Promise<WorkspaceMember | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private toEntity(doc: WithId<Document>): WorkspaceMember {
    const item = this.documents.entity(doc)
    // The raw document: `groups` are the ids, not loaded.
    const stored: unknown = doc.groups
    let groups: unknown[] = []
    if (Array.isArray(stored)) groups = stored
    return WorkspaceMember.restore({
      id: item._id,
      workspace: ObjectIds.idOfOrNull(doc.workspace) ?? '',
      user: ObjectIds.idOfOrNull(doc.user) ?? '',
      groups: groups.flatMap((group) => {
        const id = ObjectIds.idOfOrNull(group)
        if (!id) return []
        return [id]
      }),
      invitedBy: ObjectIds.idOfOrNull(doc.invitedBy),
      trashed: item.trashed === true,
      trashedAt: item.trashedAt ?? null,
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
    })
  }

  /**
   * What a write may change. `invitedBy` only once someone invited: writing a
   * missing one would add `invitedBy: null` to the response.
   */
  private toDocument(member: WorkspaceMember): Document {
    const state = member.snapshot()
    const doc: Document = {
      groups: state.groups,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
    if (state.invitedBy !== null) doc.invitedBy = state.invitedBy
    return doc
  }
}
