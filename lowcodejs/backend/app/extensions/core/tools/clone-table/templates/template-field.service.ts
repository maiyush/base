import {
  FIELD_FORMAT,
  FIELD_TYPE,
  FieldPresets,
  FIELD_GROUP_NATIVE_LIST,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Field,
  FieldPermissions,
  GoogleDriveFields,
  GroupConfiguration,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { FieldRepository } from '#repositories/field/field.repository'

/**
 * Payload of a template field. Only name, slug, type and permissions are
 * required; the rest falls back to the defaults below, which were repeated literal by
 * literal in the 34 fields of the calendar, document, forum, kanban and
 * media templates.
 */
export type TemplateFieldSet = {
  fields: Field[]
  groups?: GroupConfiguration[]
  orderList: string[]
  orderForm: string[]
  orderFilter: string[]
  orderDetail: string[]
  /** The Drive metadata -> field id mapping the template ships (Google Drive template only). */
  googleDriveFields?: GoogleDriveFields
}

export type TemplateFieldPayload = {
  readonly name: string
  readonly slug: string
  readonly type: Field['type']
  readonly permissions: FieldPermissions
  readonly required?: boolean
  readonly multiple?: boolean
  readonly format?: Field['format']
  readonly showInFilter?: boolean
  readonly defaultValue?: Field['defaultValue']
  readonly locked?: boolean
  readonly relationship?: Field['relationship']
  readonly dropdown?: Field['dropdown']
  readonly category?: Field['category']
  readonly group?: Field['group']
  readonly widthInForm?: Field['widthInForm']
  readonly widthInList?: Field['widthInList']
  readonly widthInDetail?: Field['widthInDetail']
}

const TEMPLATE_FIELD_DEFAULTS = {
  required: false,
  multiple: false,
  format: null,
  showInFilter: false,
  defaultValue: null,
  locked: true,
  relationship: null,
  dropdown: [],
  category: [],
  group: null,
  widthInForm: 100,
  widthInList: 100,
  widthInDetail: null,
}

/**
 * The fields the built-in templates create: the field with the defaults, the
 * group subfield, the group natives and the group assembled with the `_schema`.
 * Before they were loose functions that received the store by parameter.
 */
@Service()
export default class TemplateFieldService {
  constructor(private readonly fields: FieldRepository) {}

  /**
   * Creates the field and pushes it into `createdFields`, the same pair each template
   * declared by hand before listing its own fields.
   */
  collector(
    createdFields: Array<Field>,
  ): (payload: TemplateFieldPayload) => Promise<Field> {
    return async (payload: TemplateFieldPayload): Promise<Field> => {
      const field = await this.fields.open({
        ...TEMPLATE_FIELD_DEFAULTS,
        ...payload,
      })

      createdFields.push(field)

      return field
    }
  }

  /**
   * The same payload with the same defaults, for the group subfields: those
   * do not go into `createdFields` (they go to the group's `fields`).
   */
  async groupField(payload: TemplateFieldPayload): Promise<Field> {
    const created = await this.fields.open({
      ...TEMPLATE_FIELD_DEFAULTS,
      ...payload,
    })
    return created
  }

  /** The natives of a group (`_id`, creator, dates...) with its slug. */
  async groupNatives(groupSlug: string): Promise<Array<Field>> {
    const payloads = FIELD_GROUP_NATIVE_LIST.map((field) => ({
      ...field,
      group: { slug: groupSlug },
    }))
    return this.fields.openMany(payloads)
  }

  /** The group with the `_schema` of its own fields. */
  group(
    slug: string,
    name: string,
    groupFields: Array<Field>,
  ): GroupConfiguration {
    return {
      slug,
      name,
      fields: groupFields,
      _schema: TableSchemas.of(groupFields),
    }
  }

  /** Title, description and image: the set of the mosaic and the cards. */
  async simpleMedia(): Promise<TemplateFieldSet> {
    const createdFields: Array<Field> = []

    const createField = this.collector(createdFields)

    const titleField = await createField({
      name: 'Título',
      slug: 'titulo',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 50,
    })

    const descriptionField = await createField({
      name: 'Descrição',
      slug: 'descricao',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
      locked: false,
      widthInList: 50,
    })

    const imageField = await createField({
      name: 'Imagem',
      slug: 'imagem',
      type: FIELD_TYPE.FILE,
      permissions: FieldPresets.permissions(true, true, true),
      locked: false,
      widthInForm: 50,
      widthInList: 50,
    })

    return {
      fields: createdFields,
      orderList: [imageField._id, titleField._id, descriptionField._id],
      orderForm: [titleField._id, descriptionField._id, imageField._id],
      orderFilter: [titleField._id],
      orderDetail: [titleField._id, descriptionField._id, imageField._id],
    }
  }
}
