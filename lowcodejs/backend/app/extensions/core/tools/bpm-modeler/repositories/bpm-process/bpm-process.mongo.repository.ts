import type { QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document, WithId } from 'mongodb'

import type {
  BpmElement,
  PublishedBpmProcess,
  BpmProcess,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import type {
  BpmProcessDocument,
  BpmStoredElement,
} from '#extensions/core/tools/bpm-modeler/models/bpm-process'
import { BPM_PROCESS_MODEL } from '#extensions/core/tools/bpm-modeler/models/bpm-process'
import { USER_MODEL } from '#models/user'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import { TextCollation } from '#repositories/shared/text-collation'

import type {
  BpmProcessDiagram,
  BpmProcessListCriteria,
  BpmProcessOwnedCriteria,
  BpmProcessPageCriteria,
} from './bpm-process.repository'
import { BpmProcessRepository } from './bpm-process.repository'

/**
 * The `bpm_processes` collection of the current workspace, with the owner
 * loaded the way the grid shows it (`_id`, `name`, `email`). Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class BpmProcessDocuments extends MongoDocuments<
  BpmProcess,
  BpmProcessDocument
> {
  constructor() {
    super(Database.systemDb, BPM_PROCESS_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)
    await RefLoader.loadRefs(docs, 'owner', users, USER_REF_PROJECTION)
  }
}

@Service()
export default class BpmProcessMongoRepository extends BpmProcessRepository {
  private readonly documents = new BpmProcessDocuments()

  async pageMatching(
    criteria: BpmProcessPageCriteria,
  ): Promise<PublishedBpmProcess[]> {
    return this.documents.list(this.where(criteria), {
      sort: { ...criteria.sort },
      collation: TextCollation.textSortCollation(criteria.sort),
      skip: criteria.skip,
      limit: criteria.limit,
    })
  }

  async countMatching(criteria: BpmProcessListCriteria): Promise<number> {
    return this.documents.collection().countDocuments(this.where(criteria))
  }

  async create(data: {
    title: string
    xml: string
    owner: string
  }): Promise<PublishedBpmProcess> {
    return this.documents.create({ ...data })
  }

  async findOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null> {
    return this.documents.read({
      _id: criteria.id,
      owner: criteria.owner,
      trashed: false,
    })
  }

  async updateOwned(
    criteria: BpmProcessOwnedCriteria,
    patch: { title: string; xml: string },
  ): Promise<PublishedBpmProcess | null> {
    const doc = await this.documents
      .collection()
      .findOneAndUpdate(
        { _id: criteria.id, owner: criteria.owner, trashed: false },
        { $set: patch },
      )
    return this.documents.toEntityOrNull(doc)
  }

  async setTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
    trashed: boolean,
    at: Date | null,
  ): Promise<PublishedBpmProcess | null> {
    const doc = await this.documents
      .collection()
      .findOneAndUpdate(
        { _id: criteria.id, owner: criteria.owner, trashed: !trashed },
        { $set: { trashed, trashedAt: at } },
      )
    return this.documents.toEntityOrNull(doc)
  }

  async deleteTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null> {
    const doc = await this.documents.collection().findOneAndDelete({
      _id: criteria.id,
      owner: criteria.owner,
      trashed: true,
    })
    return this.documents.toEntityOrNull(doc)
  }

  async findOwnedDiagram(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<BpmProcessDiagram | null> {
    const doc = await this.documents
      .collection()
      .findOne({ _id: criteria.id, owner: criteria.owner, trashed: false })
    if (!doc) return null
    return {
      id: String(doc._id),
      xml: doc.xml,
      elements: doc.elements.map((element) => this.element(element)),
    }
  }

  async saveElements(id: string, elements: BpmElement[]): Promise<void> {
    await this.documents
      .collection()
      .updateOne({ _id: id }, { $set: { elements } })
  }

  // A process belongs to its owner: without the filter, anyone with the capability listed,
  // read, edited and applied someone else's process.
  private where(criteria: BpmProcessListCriteria): QueryFilter {
    const where: QueryFilter = {
      owner: criteria.owner,
      trashed: criteria.trashed,
    }
    if (criteria.search) {
      where.title = { $regex: criteria.search, $options: 'i' }
    }
    return where
  }

  /** The stored element in the domain shape (`BpmElement`). */
  private element(doc: BpmStoredElement): BpmElement {
    let tableId: string | null = null
    if (doc.config?.tableId) tableId = String(doc.config.tableId)

    return {
      bpmnId: doc.bpmnId,
      type: doc.type,
      name: doc.name,
      enabled: doc.enabled,
      config: {
        tableId,
        tableSlug: doc.config?.tableSlug ?? null,
        action: doc.config?.action ?? null,
        formSchema: doc.config?.formSchema ?? null,
        kind: doc.config?.kind ?? null,
        sourceBpmnId: doc.config?.sourceBpmnId ?? null,
        dmnXml: doc.config?.dmnXml ?? null,
      },
      methodKey: doc.methodKey ?? null,
      mappedAt: doc.mappedAt ?? null,
    }
  }
}
