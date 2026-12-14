import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'

import type { CloneTableDeps } from '../clone-table.types'
import type { TableTemplateDescriptor } from '../clone-table.types'
import type { TemplateFieldSet } from './template-field.service'

export const DOCUMENT_TEMPLATE: TableTemplateDescriptor = {
  description: 'Documento',
  style: TABLE_STYLE.DOCUMENT,
  beforeSave: null,
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    const createdFields: Field[] = []

    const createField = deps.templateFields.collector(createdFields)

    const indexField = await createField({
      name: 'Índice',
      slug: 'indice',
      type: FIELD_TYPE.CATEGORY,
      required: true,
      // Required and without any option, "Novo registro" did not save: the
      // selector opened empty. An initial section makes the template usable right away.
      category: [{ id: 'geral', label: 'Geral', children: [] }],
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 50,
    })

    const titleField = await createField({
      name: 'Título',
      slug: 'titulo',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      // Documento already treated the title as required, but the field did not
      // say so and the label came out without `*`.
      required: true,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 50,
    })

    const textField = await createField({
      name: 'Texto',
      slug: 'texto',
      type: FIELD_TYPE.TEXT_LONG,
      required: true,
      format: FIELD_FORMAT.RICH_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
      locked: false,
    })

    const orderList = [indexField._id, titleField._id, textField._id]

    const orderForm = [titleField._id, indexField._id, textField._id]

    const orderFilter = [indexField._id, titleField._id]

    const orderDetail = [titleField._id, indexField._id, textField._id]

    return {
      fields: createdFields,
      orderList,
      orderForm,
      orderFilter,
      orderDetail,
    }
  },
}
