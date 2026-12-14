import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableRepository } from '#repositories/table/table.repository'
import { CsvImportSocketContract } from '#services/csv-import-socket/csv-import-socket.contract'
import CsvImportWorkerService, {
  IMPORT_CSV_LIMIT,
} from '#services/csv-import-worker/csv-import-worker.service'
import ReferenceResolverService from '#services/csv-import-worker/internal/reference-resolver/reference-resolver.service'
import RelationshipResolverService from '#services/csv-import-worker/internal/relationship-resolver/relationship-resolver.service'
import FieldService from '#services/field/field.service'
import { RedisContract } from '#services/redis/redis.contract'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowBulkWriteService from '#services/row-bulk-write/row-bulk-write.service'
import { provide } from '#tests/di-fixtures'

// The parse touches no dependency at all: they all go as an empty double.
function worker(): CsvImportWorkerService {
  return configureServiceTest({
    service: CsvImportWorkerService,
    mocks: [
      provide(RowService, {}),
      provide(RowAccessGuardService, {}),
      provide(RowBulkWriteService, {}),
      provide(FieldService, {}),
      provide(RelationshipResolverService, {}),
      provide(ReferenceResolverService, {}),
      provide(TableRepository, {}),
      provide(CsvImportSocketContract, {}),
      provide(RedisContract, {}),
    ],
  })
}

/**
 * The worker parsed the whole CSV, keeping each row, and only then compared
 * with the limit. To answer "past the limit" it is enough to read one row beyond.
 */

describe('csv-import > parse stops at the limit', () => {
  it('reads at most one row beyond the limit', async () => {
    const lines = ['nome']
    for (let i = 0; i < IMPORT_CSV_LIMIT + 500; i += 1) lines.push(`n${i}`)

    // Private method: the spec proves the cut, which is the fix.
    const rows = await worker()['parseCsv'](lines.join('\n'))

    expect(rows).toHaveLength(IMPORT_CSV_LIMIT + 1)
  })

  it('a file within the limit comes back whole', async () => {
    const rows = await worker()['parseCsv']('nome\na\nb\n')

    expect(rows).toEqual([{ nome: 'a' }, { nome: 'b' }])
  })
})
