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

/**
 * Document management: each record is a file, and the folders are the nodes
 * of the "Pastas" field (multiple CATEGORY, one item in several folders).
 * Without any folder the item shows under "Sem classificação", a filter and
 * not a node.
 */
export const DOCUMENTS_TEMPLATE: TableTemplateDescriptor = {
  description: 'Documentos',
  style: TABLE_STYLE.FILES,
  beforeSave: null,
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    const createdFields: Field[] = []

    const createField = deps.templateFields.collector(createdFields)

    // Name and File are the pair the bulk upload requires (title + file).
    const nameField = await createField({
      name: 'Nome',
      slug: 'nome',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      required: true,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 30,
    })

    const fileField = await createField({
      name: 'Arquivo',
      slug: 'arquivo',
      type: FIELD_TYPE.FILE,
      // Visible in the list: a hidden field leaves the predicate and the
      // response, and a non-privileged reader got no file and no folder
      // filter. The Documents listing does not draw either as a column.
      permissions: FieldPresets.permissions(true, true, true),
      locked: false,
      widthInForm: 50,
      widthInList: null,
    })

    const foldersField = await createField({
      name: 'Pastas',
      slug: 'pastas',
      type: FIELD_TYPE.CATEGORY,
      multiple: true,
      category: [],
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: null,
    })

    const languageField = await createField({
      name: 'Idioma',
      slug: 'idioma',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 15,
    })

    const publisherField = await createField({
      name: 'Editora',
      slug: 'editora',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 15,
    })

    const kindField = await createField({
      name: 'Tipo',
      slug: 'tipo',
      type: FIELD_TYPE.DROPDOWN,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      dropdown: [
        { id: 'artigo', label: 'Artigo', color: '#3b82f6' },
        { id: 'livro', label: 'Livro', color: '#22c55e' },
        { id: 'tese', label: 'Tese', color: '#a855f7' },
        { id: 'relatorio', label: 'Relatório', color: '#f59e0b' },
      ],
      widthInForm: 50,
      widthInList: 15,
    })

    const orderList = [
      nameField._id,
      languageField._id,
      publisherField._id,
      kindField._id,
      fileField._id,
      foldersField._id,
    ]

    const orderForm = [
      nameField._id,
      fileField._id,
      foldersField._id,
      kindField._id,
      languageField._id,
      publisherField._id,
    ]

    const orderFilter = [
      nameField._id,
      foldersField._id,
      kindField._id,
      languageField._id,
      publisherField._id,
    ]

    return {
      fields: createdFields,
      orderList,
      orderForm,
      orderFilter,
      orderDetail: orderForm,
    }
  },
}
