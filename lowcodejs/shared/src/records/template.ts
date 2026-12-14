/**
 * Template: the theme of the administrative area, read from disk
 * (`templates/<id>/`). There is no collection: the folder is the source of
 * truth (decision #66).
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { TemplateCustomizable } from '../enums/template.js'
import type { Merge } from '../merge.js'

export type TemplateFont = {
  readonly family: string
  readonly file: string
  readonly weight: string
  readonly style: string
}

/** The `template.json`, once validated. */
export type TemplateManifest = {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly author: string
  readonly description: string | null
  readonly preview: string | null
  readonly fonts: ReadonlyArray<TemplateFont>
  readonly supports: { readonly darkMode: boolean }
  readonly customizable: ReadonlyArray<TemplateCustomizable>
}

/** What `GET /templates` returns for each template. */
export type TemplateSummary = Merge<
  Pick<
    TemplateManifest,
    'id' | 'name' | 'version' | 'author' | 'description' | 'customizable'
  >,
  {
    previewUrl: string | null
    /** The families the font adjustment accepts on this template. */
    fonts: ReadonlyArray<string>
  }
>

/** The fine adjustment the Setting keeps over the active template. */
export type TemplateAdjustments = {
  readonly TEMPLATE_PRIMARY_COLOR?: string | null
  readonly TEMPLATE_RADIUS?: string | null
  readonly TEMPLATE_FONT_SANS?: string | null
}

/** What a template's CSS is refused for: a domain fact, no HTTP status. */
export type TemplateThemeError = {
  readonly code:
    | 'TEMPLATE_CSS_IMPORT'
    | 'TEMPLATE_CSS_ESCAPE'
    | 'TEMPLATE_CSS_STRUCTURE'
    | 'TEMPLATE_CSS_SELECTOR'
    | 'TEMPLATE_CSS_DECLARATION'
    | 'TEMPLATE_CSS_URL'
  readonly detail: string
}
