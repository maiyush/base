import {
  TABLE_PROFILE,
  TABLE_TYPE,
  TablePresets,
  FIELD_NATIVE_LIST,
  TableSchemas,
} from '@lowcodejs/shared'
import type { TableModelPayload } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { right } from '#core/either'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'

import {
  CALENDAR_TEMPLATE_ID,
  CARDS_TEMPLATE_ID,
  DOCUMENT_TEMPLATE_ID,
  DOCUMENTS_TEMPLATE_ID,
  FORUM_TEMPLATE_ID,
  GOOGLE_DRIVE_TEMPLATE_ID,
  KANBAN_TEMPLATE_ID,
  MOSAIC_TEMPLATE_ID,
} from '../clone-table.constants'
import type {
  CloneTableDeps,
  CloneTableResponse,
  CloneTableUseCasePayload,
  TableTemplateDescriptor,
} from '../clone-table.types'
import { CALENDAR_TEMPLATE } from './calendar-template'
import { CARDS_TEMPLATE } from './cards-template'
import { DOCUMENT_TEMPLATE } from './document-template'
import { DOCUMENTS_TEMPLATE } from './documents-template'
import { FORUM_TEMPLATE } from './forum-template'
import { GOOGLE_DRIVE_TEMPLATE } from './google-drive-template'
import { KANBAN_TEMPLATE } from './kanban-template'
import { MOSAIC_TEMPLATE } from './mosaic-template'

const TEMPLATES: Readonly<Record<string, TableTemplateDescriptor>> = {
  [KANBAN_TEMPLATE_ID]: KANBAN_TEMPLATE,
  [CARDS_TEMPLATE_ID]: CARDS_TEMPLATE,
  [MOSAIC_TEMPLATE_ID]: MOSAIC_TEMPLATE,
  [DOCUMENT_TEMPLATE_ID]: DOCUMENT_TEMPLATE,
  [FORUM_TEMPLATE_ID]: FORUM_TEMPLATE,
  [CALENDAR_TEMPLATE_ID]: CALENDAR_TEMPLATE,
  [DOCUMENTS_TEMPLATE_ID]: DOCUMENTS_TEMPLATE,
  [GOOGLE_DRIVE_TEMPLATE_ID]: GOOGLE_DRIVE_TEMPLATE,
}

@Service()
export default class TableTemplateService {
  constructor(
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
  ) {}

  /** `null` when the id is not a built-in template's. */
  findById(baseTableId: string): TableTemplateDescriptor | null {
    return TEMPLATES[baseTableId] ?? null
  }

  async create(
    descriptor: TableTemplateDescriptor,
    payload: CloneTableUseCasePayload,
    deps: CloneTableDeps,
  ): Promise<CloneTableResponse> {
    const built = await descriptor.buildFields(deps)
    const nativeFields = await this.fields.openMany(FIELD_NATIVE_LIST)
    const nativeFieldIds = nativeFields.map((field) => field._id)

    const createPayload: TableModelPayload = {
      _schema: TableSchemas.of(
        [...nativeFields, ...built.fields],
        built.groups,
      ),
      name: payload.name,
      slug: deps.slugService.normalize(payload.name),
      description: descriptor.description,
      type: TABLE_TYPE.TABLE,
      logo: null,
      fields: [...nativeFieldIds, ...built.fields.map((field) => field._id)],
      // The `_schema` above already builds the subdocuments from `built.groups`,
      // but the table was born with `groups: []` (model default): kanban, forum and
      // calendar silently lost the group configuration, with the
      // FIELD_GROUP fields already created pointing to no group.
      groups: built.groups ?? [],
      style: descriptor.style,
      // A new table is born in the permission model, never with `permissions:
      // null`: without a binding every action is denied.
      permissions: TablePresets.defaultPermissions(null),
      members: [{ user: payload.actor.id, profile: TABLE_PROFILE.OWNER }],
      owner: payload.actor.id,
      fieldOrderList: [...nativeFieldIds, ...built.orderList],
      fieldOrderForm: [...nativeFieldIds, ...built.orderForm],
      fieldOrderFilter: [...nativeFieldIds, ...built.orderFilter],
      fieldOrderDetail: [...nativeFieldIds, ...built.orderDetail],
      methods: {
        onLoad: { code: null },
        beforeSave: { code: descriptor.beforeSave },
        afterSave: { code: null },
      },
      googleDriveFields: built.googleDriveFields,
    }

    const table = await this.tables.open(createPayload)

    await descriptor.seed?.({
      table,
      fields: built.fields,
      payload,
      deps,
    })

    return right({ table, fieldIdMap: {} })
  }
}
