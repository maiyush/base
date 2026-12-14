import {
  TEMPLATE_CUSTOMIZABLE,
  TEMPLATE_RADIUS_RANGE,
  TEMPLATE_SYSTEM_FONTS,
} from '@lowcodejs/shared'
import type {
  TemplateAdjustments,
  TemplateCustomizable,
  TemplateManifest,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type { TemplateAdjustmentError } from './template.errors'

type AdjustmentField = keyof TemplateAdjustments

/** A template: the manifest and the rules over its adjustments. */
export class Template {
  private static readonly HEX_COLOR = /^#[0-9a-fA-F]{6}$/
  private static readonly REM = /^(\d+(?:\.\d+)?)rem$/

  /** The setting each adjustment writes, and what the manifest must allow. */
  private static readonly ADJUSTMENT_FIELD = {
    TEMPLATE_PRIMARY_COLOR: TEMPLATE_CUSTOMIZABLE.PRIMARY,
    TEMPLATE_RADIUS: TEMPLATE_CUSTOMIZABLE.RADIUS,
    TEMPLATE_FONT_SANS: TEMPLATE_CUSTOMIZABLE.FONT_SANS,
  } as const satisfies Record<AdjustmentField, TemplateCustomizable>

  /** The families the font adjustment accepts for this template. */
  static fontFamilies(manifest: TemplateManifest): ReadonlyArray<string> {
    const declared = manifest.fonts.map((font) => font.family)
    return [...new Set([...declared, ...TEMPLATE_SYSTEM_FONTS])]
  }

  /**
   * The fine adjustments over a template: each one only when the manifest
   * lists it as customizable, and with a value the page can trust (a hex
   * color, a radius in range, a declared or system font). `null` clears.
   */
  static adjust(
    manifest: TemplateManifest,
    adjustments: TemplateAdjustments,
  ): Either<TemplateAdjustmentError, TemplateAdjustments> {
    const fields: ReadonlyArray<AdjustmentField> = [
      'TEMPLATE_PRIMARY_COLOR',
      'TEMPLATE_RADIUS',
      'TEMPLATE_FONT_SANS',
    ]

    for (const field of fields) {
      const value = adjustments[field]
      if (value === undefined || value === null) continue

      if (!manifest.customizable.includes(Template.ADJUSTMENT_FIELD[field])) {
        return left({ code: 'TEMPLATE_ADJUSTMENT_NOT_ALLOWED', field })
      }
      if (!Template.validValue(manifest, field, value)) {
        return left({ code: 'TEMPLATE_ADJUSTMENT_INVALID', field })
      }
    }

    return right(adjustments)
  }

  private static validValue(
    manifest: TemplateManifest,
    field: AdjustmentField,
    value: string,
  ): boolean {
    if (field === 'TEMPLATE_PRIMARY_COLOR')
      return Template.HEX_COLOR.test(value)

    if (field === 'TEMPLATE_RADIUS') {
      const match = Template.REM.exec(value)
      if (!match) return false
      const size = Number(match[1])
      return (
        size >= TEMPLATE_RADIUS_RANGE.min && size <= TEMPLATE_RADIUS_RANGE.max
      )
    }

    return Template.fontFamilies(manifest).includes(value)
  }
}
