import { Service } from 'fastify-decorators'

import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { CONDITIONAL_FIELDS_CONFIG_MODEL } from '#extensions/forms/plugins/conditional-fields/models/conditional-fields-config'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import { ConditionalFieldsConfigRepository } from './conditional-fields-config.repository'

/**
 * The `conditional_fields_configs` collection of the current plane. Private to
 * the repository: nothing outside sees the collection (`backend-fastify.md` §4).
 */
class ConditionalFieldsConfigDocuments extends MongoDocuments<ConditionalFieldsConfig> {
  constructor() {
    super(Database.systemDb, CONDITIONAL_FIELDS_CONFIG_MODEL)
  }
}

@Service()
export default class ConditionalFieldsConfigMongoRepository extends ConditionalFieldsConfigRepository {
  private readonly documents = new ConditionalFieldsConfigDocuments()

  async findByTable(
    tableId: string,
    tableSlug: string,
  ): Promise<ConditionalFieldsConfig> {
    const config = await this.documents.read({ tableId })
    if (config) return config
    return { tableId, tableSlug, rules: [] }
  }

  async save(
    config: ConditionalFieldsConfig,
  ): Promise<ConditionalFieldsConfig> {
    return this.documents.upsert(
      { tableId: config.tableId },
      { tableSlug: config.tableSlug, rules: config.rules },
    )
  }

  /**
   * Reads and rewrites instead of `$pull`: the field leaves two places in two
   * ways -- the rule that starts from it goes whole, and in the targets only
   * the id inside each kept rule's `showFieldIds`/`hideFieldIds` goes. `$pull`
   * does not reach an array inside an array subdocument without a positional
   * filter, and the config is **one** document per table: the extra round trip
   * costs less than that expression.
   */
  async forgetField(params: {
    tableSlug: string
    fieldId: string
  }): Promise<number> {
    const docs = await this.documents
      .collection()
      .find({ tableSlug: params.tableSlug })
      .toArray()

    let changed = 0

    for (const doc of docs) {
      const config = this.documents.entity(doc)
      const rules = this.withoutField(config.rules, params.fieldId)

      if (JSON.stringify(rules) === JSON.stringify(config.rules)) continue

      await this.documents
        .collection()
        .updateOne({ _id: doc._id }, { $set: { rules } })

      changed += 1
    }

    return changed
  }

  async deleteForTable(tableSlug: string): Promise<number> {
    const result = await this.documents.collection().deleteMany({ tableSlug })

    return result.deletedCount ?? 0
  }
}
