import { Service } from 'fastify-decorators'

import type { DocTranscriptionConfig } from '#extensions/core/tools/doc-transcription/doc-transcription.types'
import { DOC_TRANSCRIPTION_CONFIG_MODEL } from '#extensions/core/tools/doc-transcription/models/doc-transcription-config'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import { DocTranscriptionConfigRepository } from './doc-transcription-config.repository'

/**
 * The `doc_transcription_config` collection of the current plane. Private to
 * the repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class DocTranscriptionConfigDocuments extends MongoDocuments<DocTranscriptionConfig> {
  constructor() {
    super(Database.systemDb, DOC_TRANSCRIPTION_CONFIG_MODEL)
  }
}

@Service()
export default class DocTranscriptionConfigMongoRepository extends DocTranscriptionConfigRepository {
  private readonly documents = new DocTranscriptionConfigDocuments()

  async findCurrent(): Promise<DocTranscriptionConfig | null> {
    return this.documents.read({ _id: this.planeId() })
  }

  async createCurrent(): Promise<DocTranscriptionConfig> {
    return this.documents.create({
      _id: this.planeId(),
      apiUrl: null,
      documentTypes: [],
    })
  }

  async saveCurrent(
    patch: Partial<DocTranscriptionConfig>,
  ): Promise<DocTranscriptionConfig> {
    return this.documents.upsert({ _id: this.planeId() }, patch)
  }
}
