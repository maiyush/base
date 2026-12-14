import { configureServiceTest } from 'fastify-decorators/testing'

import type { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import FieldService from '#services/field/field.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import { PasswordContract } from '#services/password/password.contract'
import { PasswordFake } from '#services/password/password.fake'
import PermissionService from '#services/permission/permission.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'

/** The real CSV builder, its file names dated at `now`. */
export function csvExport(now: Date): CsvExportService {
  const date = new DateFake(now)
  return configureServiceTest({
    service: CsvExportService,
    mocks: [
      provide(DateContract, date),
      provide(
        SlugService,
        configureServiceTest({
          service: SlugService,
          mocks: [provide(DateContract, date)],
        }),
      ),
    ],
  })
}

/** The real field formatter of the exports; only `format` is reached. */
export function fieldServiceFor(
  fields: FieldMemoryRepository,
  now: Date,
): FieldService {
  return configureServiceTest({
    service: FieldService,
    mocks: [
      provide(FieldRepository, fields),
      provide(DateContract, new DateFake(now)),
    ],
  })
}

/** The real password masking and hashing, over `PasswordFake`. */
export function rowSecrecy(): RowSecrecyService {
  return configureServiceTest({
    service: RowSecrecyService,
    mocks: [provide(PasswordContract, new PasswordFake())],
  })
}

/**
 * The real projection of what a reader may see, over the visibility the spec
 * decides and the tables of the spec. Only a RELATIONSHIP field reaches the
 * permission, and no route spec here crosses one.
 */
export function rowNestedProjection(
  visibility: Pick<FieldVisibilityService, 'hiddenSlugs' | 'project'>,
  tables: TableRepository,
): RowNestedProjectionService {
  return configureServiceTest({
    service: RowNestedProjectionService,
    mocks: [
      provide(FieldVisibilityService, visibility),
      provide(TableRepository, tables),
      provide(PermissionService, {}),
    ],
  })
}
