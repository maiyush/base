import { Service } from 'fastify-decorators'

import { PASSWORD_CHANNEL_MODEL } from '#extensions/apps/modules/passwords/models/password-channel'
import type { PasswordChannel } from '#extensions/apps/modules/passwords/passwords.types'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'

import type {
  PasswordChannelPatch,
  PasswordChannelRecord,
} from './password-channel.repository'
import { PasswordChannelRepository } from './password-channel.repository'

type StoredChannel = Omit<PasswordChannel, 'entriesCount'>

/**
 * The `password_channels` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class PasswordChannelDocuments extends MongoDocuments<StoredChannel> {
  constructor() {
    super(Database.systemDb, PASSWORD_CHANNEL_MODEL)
  }
}

@Service()
export default class PasswordChannelMongoRepository extends PasswordChannelRepository {
  private readonly documents = new PasswordChannelDocuments()

  async listVisibleTo(userId: string): Promise<PasswordChannelRecord[]> {
    const docs = await this.documents
      .collection()
      .find(
        {
          $or: [{ owner: userId }, { members: userId }, { private: false }],
        },
        { sort: { updatedAt: -1 } },
      )
      .toArray()
    return this.documents
      .entities(docs)
      .map((channel) => this.toRecord(channel))
  }

  async findById(id: string): Promise<PasswordChannelRecord | null> {
    const doc = await this.documents.collection().findOne({ _id: id })
    if (!doc) return null
    return this.toRecord(this.documents.entity(doc))
  }

  async create(data: {
    name: string
    description: string | null
    private: boolean
    owner: string
    members: string[]
  }): Promise<PasswordChannelRecord> {
    return this.toRecord(await this.documents.create({ ...data }))
  }

  async update(
    id: string,
    patch: PasswordChannelPatch,
  ): Promise<PasswordChannelRecord | null> {
    const doc = await this.documents
      .collection()
      .findOneAndUpdate({ _id: id }, { $set: patch })
    if (!doc) return null
    return this.toRecord(this.documents.entity(doc))
  }

  async delete(id: string): Promise<void> {
    await this.documents.collection().deleteOne({ _id: id })
  }

  private toRecord(channel: StoredChannel): PasswordChannelRecord {
    return {
      _id: this.id(channel._id),
      name: channel.name,
      description: channel.description ?? null,
      private: channel.private,
      owner: this.id(channel.owner),
      members: channel.members.map((member) => this.id(member)),
      createdAt: new Date(channel.createdAt),
      updatedAt: new Date(channel.updatedAt),
    }
  }

  private id(value: unknown): string {
    return ObjectIds.idOfOrNull(value) ?? ''
  }
}
