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
 * A list whose records are Google Drive files. It ships already mapped
 * (`googleDriveFields`): the metadata of an inserted file lands in these fields with nothing to
 * configure. The option ids of "Formato" are the keys `GoogleDriveRowService.formatOf` writes.
 */
export const GOOGLE_DRIVE_TEMPLATE: TableTemplateDescriptor = {
  description: 'Lista de arquivos do Google Drive',
  style: TABLE_STYLE.LIST,
  beforeSave: null,
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    const createdFields: Field[] = []

    const createField = deps.templateFields.collector(createdFields)

    const titleField = await createField({
      name: 'Título',
      slug: 'titulo',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      required: true,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 30,
    })

    const formatField = await createField({
      name: 'Formato',
      slug: 'formato',
      type: FIELD_TYPE.DROPDOWN,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      dropdown: [
        { id: 'pdf', label: 'PDF', color: '#ef4444' },
        { id: 'documento', label: 'Documento', color: '#3b82f6' },
        { id: 'planilha', label: 'Planilha', color: '#22c55e' },
        { id: 'apresentacao', label: 'Apresentação', color: '#f59e0b' },
        { id: 'imagem', label: 'Imagem', color: '#a855f7' },
        { id: 'pasta', label: 'Pasta', color: '#64748b' },
        { id: 'outro', label: 'Outro', color: '#94a3b8' },
      ],
      widthInForm: 50,
      widthInList: 15,
    })

    const authorField = await createField({
      name: 'Autor',
      slug: 'autor',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 20,
    })

    const updatedField = await createField({
      name: 'Atualizado em',
      slug: 'atualizado-em',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      locked: false,
      widthInForm: 50,
      widthInList: 15,
    })

    const linkField = await createField({
      name: 'Link do Drive',
      slug: 'link-do-drive',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.URL,
      permissions: FieldPresets.permissions(true, true, true),
      locked: false,
      widthInForm: 50,
      widthInList: 20,
    })

    const coverField = await createField({
      name: 'Imagem de capa',
      slug: 'imagem-de-capa',
      type: FIELD_TYPE.FILE,
      permissions: FieldPresets.permissions(true, true, true),
      locked: false,
      widthInForm: 50,
      widthInList: null,
    })

    const order = [
      titleField._id,
      formatField._id,
      authorField._id,
      updatedField._id,
      linkField._id,
      coverField._id,
    ]

    return {
      fields: createdFields,
      orderList: order,
      orderForm: order,
      orderFilter: [
        titleField._id,
        formatField._id,
        authorField._id,
        updatedField._id,
      ],
      orderDetail: order,
      googleDriveFields: {
        name: titleField._id,
        mimeType: formatField._id,
        owner: authorField._id,
        modifiedTime: updatedField._id,
        link: linkField._id,
        thumbnail: coverField._id,
      },
    }
  },
}
