import crypto from 'node:crypto'

import { FIELD_FORMAT, FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import type {
  Category,
  Dropdown,
  Field,
  FieldConfigurationRelationship,
  ValueOf,
} from '@lowcodejs/shared'

const FIELD_BASE: Omit<Field, '_id'> = {
  name: 'Campo',
  slug: 'campo',
  type: FIELD_TYPE.TEXT_SHORT,
  required: false,
  multiple: false,
  format: null,
  validations: [],
  showInFilter: false,
  permissions: FieldPresets.permissions(true, true, true),
  widthInForm: 50,
  widthInList: 10,
  widthInDetail: 50,
  defaultValue: null,
  locked: false,
  native: false,
  relationship: null,
  dropdown: [],
  category: [],
  group: null,
  createdAt: new Date(),
  updatedAt: null,
  trashedAt: null,
  trashed: false,
}

type FieldOverrides = Partial<Field>

/** Field records for the specs, one maker per type. */
export class FieldFactory {
  /**
   * A complete `Field` (every context PUBLIC, `native: false`) with whatever the
   * case overrides. Replaces the specs' `{ slug, type } as Field`: whoever
   * depends on `permissions: null` passes the override explicitly.
   */
  static readonly makeField = (overrides: FieldOverrides = {}): Field => {
    return {
      ...FIELD_BASE,
      _id: crypto.randomUUID(),
      ...overrides,
    }
  }

  static readonly makeTextShortField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Texto Curto',
      slug: 'texto-curto',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      ...overrides,
    })
  }

  static readonly makeTextShortWithFormat = (
    format: ValueOf<typeof FIELD_FORMAT>,
    overrides?: FieldOverrides,
  ): Field => {
    const slug = `campo-${format.toLowerCase().replace(/_/g, '-')}`
    return FieldFactory.makeField({
      name: `Campo ${format}`,
      slug,
      type: FIELD_TYPE.TEXT_SHORT,
      format,
      ...overrides,
    })
  }

  static readonly makePasswordField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Senha',
      slug: 'senha',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.PASSWORD,
      ...overrides,
    })
  }

  static readonly makeTextLongField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Texto Longo',
      slug: 'texto-longo',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.RICH_TEXT,
      ...overrides,
    })
  }

  static readonly makeDateField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Data',
      slug: 'data',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
      ...overrides,
    })
  }

  static readonly makeDropdownField = (
    options: Dropdown[],
    overrides?: FieldOverrides,
  ): Field => {
    return FieldFactory.makeField({
      name: 'Opcao',
      slug: 'opcao',
      type: FIELD_TYPE.DROPDOWN,
      dropdown: options,
      ...overrides,
    })
  }

  static readonly makeRelationshipField = (
    config: FieldConfigurationRelationship,
    overrides?: FieldOverrides,
  ): Field => {
    return FieldFactory.makeField({
      name: 'Relacionamento',
      slug: 'relacionamento',
      type: FIELD_TYPE.RELATIONSHIP,
      relationship: config,
      ...overrides,
    })
  }

  static readonly makeFileField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Arquivo',
      slug: 'arquivo',
      type: FIELD_TYPE.FILE,
      ...overrides,
    })
  }

  static readonly makeFieldGroupField = (
    groupSlug: string,
    overrides?: FieldOverrides,
  ): Field => {
    return FieldFactory.makeField({
      name: 'Grupo',
      slug: groupSlug,
      type: FIELD_TYPE.FIELD_GROUP,
      group: { slug: groupSlug },
      ...overrides,
    })
  }

  static readonly makeCategoryField = (
    categories: Category[],
    overrides?: FieldOverrides,
  ): Field => {
    return FieldFactory.makeField({
      name: 'Categoria',
      slug: 'categoria',
      type: FIELD_TYPE.CATEGORY,
      category: categories,
      ...overrides,
    })
  }

  static readonly makeUserField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Usuario',
      slug: 'usuario',
      type: FIELD_TYPE.USER,
      ...overrides,
    })
  }

  static readonly makeReactionField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Reacao',
      slug: 'reacao',
      type: FIELD_TYPE.REACTION,
      ...overrides,
    })
  }

  static readonly makeEvaluationField = (overrides?: FieldOverrides): Field => {
    return FieldFactory.makeField({
      name: 'Avaliacao',
      slug: 'avaliacao',
      type: FIELD_TYPE.EVALUATION,
      ...overrides,
    })
  }
}
