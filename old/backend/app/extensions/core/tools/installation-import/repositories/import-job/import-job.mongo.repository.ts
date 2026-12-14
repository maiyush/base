import { Service } from 'fastify-decorators'

import type { ImportJob } from '#extensions/core/tools/installation-import/ir.types'
import { IMPORT_JOB_MODEL } from '#extensions/core/tools/installation-import/models/import-job'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import type { ImportJobPatch } from './import-job.repository'
import { ImportJobRepository } from './import-job.repository'

/**
 * The `import-jobs` collection of the current workspace. Private to the
 * repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class ImportJobDocuments extends MongoDocuments<ImportJob> {
  constructor() {
    super(Database.systemDb, IMPORT_JOB_MODEL)
  }
}

@Service()
export default class ImportJobMongoRepository extends ImportJobRepository {
  private readonly documents = new ImportJobDocuments()

  async createQueued(data: {
    planId: string
    userId: string
  }): Promise<ImportJob> {
    return this.documents.create({
      ...data,
      status: 'queued',
      phase: 'queued',
    })
  }

  async findOwned(id: string, userId: string): Promise<ImportJob | null> {
    return this.documents.read({ _id: id, userId })
  }

  async patch(id: string, patch: ImportJobPatch): Promise<void> {
    await this.documents.collection().updateOne({ _id: id }, { $set: patch })
  }
}
