import { Service } from 'fastify-decorators'

import { PASSWORD_ENTRY_MODEL } from '#extensions/apps/modules/passwords/models/password-entry'
import type { PasswordEntry } from '#extensions/apps/modules/passwords/passwords.types'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'

import type {
  PasswordEntryPatch,
  PasswordEntryRecord,
} from './password-entry.repository'
import { PasswordEntryRepository } from './password-entry.repository'

/**
 * The `password_entries` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class PasswordEntryDocuments extends MongoDocuments<PasswordEntry> {
  constructor() {
    super(Database.systemDb, PASSWORD_ENTRY_MODEL)
  }
}

@Service()
export default class PasswordEntryMongoRepository extends PasswordEntryRepository {
  private readonly documents = new PasswordEntryDocuments()

  async countByChannel(channelId: string): Promise<number> {
    return this.documents.collection().countDocuments({ channel: channelId })
  }

  async listByChannel(channelId: string): Promise<PasswordEntryRecord[]> {
    const docs = await this.documents
      .collection()
      .find({ channel: channelId }, { sort: { updatedAt: -1 } })
      .toArray()
    return this.documents.entities(docs).map((entry) => this.toRecord(entry))
  }

  async findInChannel(
    id: string,
    channelId: string,
  ): Promise<PasswordEntryRecord | null> {
    const doc = await this.documents
      .collection()
      .findOne({ _id: id, channel: channelId })
    if (!doc) return null
    return this.toRecord(this.documents.entity(doc))
  }

  async create(data: {
    channel: string
    title: string
    username: string | null
    url: string | null
    secret: string
    notes: string | null
    author: string
  }): Promise<PasswordEntryRecord> {
    return this.toRecord(await this.documents.create({ ...data }))
  }

  async update(
    id: string,
    patch: PasswordEntryPatch,
  ): Promise<PasswordEntryRecord | null> {
    const doc = await this.documents
      .collection()
      .findOneAndUpdate({ _id: id }, { $set: patch })
    if (!doc) return null
    return this.toRecord(this.documents.entity(doc))
  }

  async deleteInChannel(id: string, channelId: string): Promise<boolean> {
    const deleted = await this.documents
      .collection()
      .findOneAndDelete({ _id: id, channel: channelId })
    return Boolean(deleted)
  }

  async deleteByChannel(channelId: string): Promise<void> {
    await this.documents.collection().deleteMany({ channel: channelId })
  }

  private toRecord(entry: PasswordEntry): PasswordEntryRecord {
    return {
      _id: this.id(entry._id),
      channel: this.id(entry.channel),
      title: entry.title,
      username: entry.username ?? null,
      url: entry.url ?? null,
      secret: entry.secret,
      notes: entry.notes ?? null,
      author: this.id(entry.author),
      createdAt: new Date(entry.createdAt),
      updatedAt: new Date(entry.updatedAt),
    }
  }

  private id(value: unknown): string {
    return ObjectIds.idOfOrNull(value) ?? ''
  }
}
