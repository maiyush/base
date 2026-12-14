import { TABLE_STYLE } from '@lowcodejs/shared'

import type { CloneTableDeps } from '../clone-table.types'
import type { TableTemplateDescriptor } from '../clone-table.types'
import type { TemplateFieldSet } from './template-field.service'

export const CARDS_TEMPLATE: TableTemplateDescriptor = {
  description: 'Cards',
  style: TABLE_STYLE.CARD,
  beforeSave: null,
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    return deps.templateFields.simpleMedia()
  },
}
