import type { Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'
import RelationshipDeletionService from '#services/relationship-deletion/relationship-deletion.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

/**
 * Permanent deletion of a table: the fields, the relationship definitions and links
 * that touch it (§9), the collection (or Postgres table) of the
 * records, the document and the `table.removed` announcement. The sequence was written
 * the same in the single `delete` and in emptying the trash.
 *
 * It stays out of `table-lifecycle` because it needs `relationship-deletion`,
 * which already injects `table-lifecycle`: in the same service DI would close a cycle.
 */
@Service()
export default class TablePurgeService {
  constructor(
    private readonly relationshipDeletion: RelationshipDeletionService,
    private readonly events: DomainEventsService,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly tableLifecycle: TableLifecycleService,
  ) {}

  async purge(table: Pick<Table, '_id' | 'slug' | 'fields'>): Promise<void> {
    const fieldIds = table.fields?.map((f) => f._id) ?? []
    if (fieldIds.length > 0) {
      await this.fields.deleteMany(fieldIds)
    }

    // Without this the relation kept pointing to a table that no longer exists.
    await this.relationshipDeletion.cleanupTable(table._id)

    await this.tableLifecycle.drop(table.slug, String(table._id))
    await this.tables.delete(table._id)

    // The fields all left at once, so the announcement is of the table: whoever
    // subscribes cleans in a single query.
    await this.events.publish('table.removed', {
      tableSlug: table.slug,
      tableId: table._id,
    })
  }
}
