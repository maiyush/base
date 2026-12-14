import { TABLE_STYLE } from '@lowcodejs/shared'

import type { CloneTableDeps } from '../clone-table.types'
import type { TableTemplateDescriptor } from '../clone-table.types'
import type { TemplateFieldSet } from './template-field.service'

export const MOSAIC_TEMPLATE: TableTemplateDescriptor = {
  description: 'Mosaico',
  style: TABLE_STYLE.MOSAIC,
  beforeSave: null,
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    return deps.templateFields.simpleMedia()
  },
}
