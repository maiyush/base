import type { JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { CASCADE_DROPDOWN_CONFIG_MODEL } from '#extensions/forms/plugins/cascade-dropdown/models/cascade-dropdown-config'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'

import type { CascadeDropdownFieldRef } from './cascade-dropdown-config.repository'
import { CascadeDropdownConfigRepository } from './cascade-dropdown-config.repository'

/**
 * The `cascade_dropdown_field_configs` collection of the current plane.
 * Private to the repository: nothing outside sees the collection
 * (`backend-fastify.md` §4).
 */
class CascadeDropdownConfigDocuments extends MongoDocuments<CascadeDropdownConfig> {
  constructor() {
    super(Database.systemDb, CASCADE_DROPDOWN_CONFIG_MODEL)
  }
}

@Service()
export default class CascadeDropdownConfigMongoRepository extends CascadeDropdownConfigRepository {
  private readonly documents = new CascadeDropdownConfigDocuments()

  async findByTarget(
    _targetTableSlug: string,
    targetFieldId: string,
  ): Promise<CascadeDropdownConfig | null> {
    return this.documents.read({ targetFieldId })
  }

  async save(data: CascadeDropdownConfig): Promise<CascadeDropdownConfig> {
    return this.documents.upsert({ targetFieldId: data.targetFieldId }, data)
  }

  async deleteForField(ref: CascadeDropdownFieldRef): Promise<number> {
    const fieldRefs: Array<JsonObject> = [
      { targetTableSlug: ref.tableSlug, targetFieldId: ref.fieldId },
      { targetTableSlug: ref.tableSlug, parentFieldId: ref.fieldId },
      { sourceTableSlug: ref.tableSlug, childFieldId: ref.fieldId },
      {
        sourceTableSlug: ref.tableSlug,
        filters: { $elemMatch: { fieldId: ref.fieldId } },
      },
    ]

    if (ref.fieldSlug) {
      fieldRefs.push(
        { targetTableSlug: ref.tableSlug, targetFieldSlug: ref.fieldSlug },
        { targetTableSlug: ref.tableSlug, parentFieldSlug: ref.fieldSlug },
        { sourceTableSlug: ref.tableSlug, childFieldSlug: ref.fieldSlug },
        {
          sourceTableSlug: ref.tableSlug,
          filters: { $elemMatch: { fieldSlug: ref.fieldSlug } },
        },
      )
    }

    const result = await this.documents
      .collection()
      .deleteMany({ $or: fieldRefs })

    return result.deletedCount ?? 0
  }

  async deleteForTable(tableSlug: string): Promise<number> {
    const result = await this.documents.collection().deleteMany({
      $or: [{ targetTableSlug: tableSlug }, { sourceTableSlug: tableSlug }],
    })

    return result.deletedCount ?? 0
  }
}
