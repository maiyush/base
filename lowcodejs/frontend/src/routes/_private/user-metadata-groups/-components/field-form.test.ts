import { describe, expect, it } from 'vitest'

import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import type { AdministratorUserMetadataFieldShowResponse } from '@lowcodejs/shared'

import {
  BLOCKED_METADATA_TYPES,
  metadataFieldCreateDefaults,
  metadataFieldCreatePayload,
  metadataFieldToFormValues,
  metadataFieldUpdatePayload,
} from './field-form'

const CPF: AdministratorUserMetadataFieldShowResponse = {
  slug: 'cpf',
  name: 'CPF',
  type: FIELD_TYPE.TEXT_SHORT,
  required: true,
  multiple: false,
  format: FIELD_FORMAT.CPF,
  validations: [],
  dropdown: [],
  category: [],
  widthInForm: 50,
  permissions: { selfEdit: true, visibleInList: false },
}

describe('metadata field form', () => {
  it('hides the types that point to another aggregate', () => {
    expect(BLOCKED_METADATA_TYPES).toEqual(
      expect.arrayContaining([
        FIELD_TYPE.RELATIONSHIP,
        FIELD_TYPE.FILE,
        FIELD_TYPE.USER,
        FIELD_TYPE.FIELD_GROUP,
        FIELD_TYPE.REACTION,
      ]),
    )
    expect(BLOCKED_METADATA_TYPES).not.toContain(FIELD_TYPE.TEXT_SHORT)
    expect(BLOCKED_METADATA_TYPES).not.toContain(FIELD_TYPE.DROPDOWN)
    expect(BLOCKED_METADATA_TYPES).not.toContain(FIELD_TYPE.CATEGORY)
  })

  it('reads the stored field back into the form', () => {
    expect(metadataFieldToFormValues(CPF)).toMatchObject({
      name: 'CPF',
      format: FIELD_FORMAT.CPF,
      required: true,
      selfEdit: true,
      visibleInList: false,
    })
  })

  it('builds the create body with the permissions nested and the format only when chosen', () => {
    const body = metadataFieldCreatePayload(
      'g1',
      {
        ...metadataFieldCreateDefaults,
        name: 'Departamento',
        format: FIELD_FORMAT.ALPHA_NUMERIC,
        selfEdit: true,
      },
      FIELD_TYPE.TEXT_SHORT,
    )

    expect(body).toMatchObject({
      _id: 'g1',
      name: 'Departamento',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: { selfEdit: true, visibleInList: false },
    })
    expect(body).not.toHaveProperty('dropdown')
    expect(body).not.toHaveProperty('category')
  })

  it('sends the options only for a dropdown', () => {
    const body = metadataFieldCreatePayload(
      'g1',
      {
        ...metadataFieldCreateDefaults,
        name: 'Setor',
        dropdown: [{ id: 'ti', label: 'TI', color: null }],
      },
      FIELD_TYPE.DROPDOWN,
    )

    expect(body.dropdown).toEqual([{ id: 'ti', label: 'TI', color: null }])
  })

  it('builds the update body keyed by the slug, without the type', () => {
    const body = metadataFieldUpdatePayload('g1', CPF, {
      ...metadataFieldToFormValues(CPF),
      name: 'Documento',
    })

    expect(body).toMatchObject({ _id: 'g1', slug: 'cpf', name: 'Documento' })
    expect(body).not.toHaveProperty('type')
  })
})
