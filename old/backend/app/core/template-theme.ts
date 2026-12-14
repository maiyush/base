import type { TemplateThemeError } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

/**
 * The rules over a template's `theme.css`. Pure, and in `core/` because the
 * template service applies them at boot while it builds the catalog.
 */
export class TemplateTheme {
  private static readonly COMMENT = /\/\*[\s\S]*?\*\//g
  private static readonly BLOCK = /^\s*([^{}]+)\{([^{}]*)\}/
  private static readonly COLOR_SCHEME = /^(light|dark|light dark)$/
  private static readonly VARIABLE = /^--[A-Za-z0-9_-]+$/
  private static readonly FONT_URL =
    /url\(\s*(["']?)\.\/fonts\/([\w.-]+)\1\s*\)/g
  private static readonly ANY_URL = /url\s*\(/gi
  private static readonly FONT_FACE_PROPERTIES = new Set([
    'font-family',
    'src',
    'font-weight',
    'font-style',
    'font-display',
    'unicode-range',
  ])

  /**
   * Validates `theme.css` and returns it ready to serve. The file belongs to
   * whoever wrote the template, so it only gets in as CSS variables under the
   * template's own `:root[data-template]` selectors, plus `@font-face` for
   * files the manifest declares. Anything else reaches the page of every
   * visitor, the login included.
   *
   * The `.dark` block is also served under `prefers-color-scheme: dark` for a
   * visitor who chose nothing (neither `.dark` nor `.light` on `<html>`): the
   * platform follows the system then, and without this copy the light block
   * of the template (more specific than the base `:root`) would hide the dark
   * tokens of `styles.css`.
   */
  static theme(
    id: string,
    css: string,
    fontFiles: ReadonlySet<string>,
  ): Either<TemplateThemeError, string> {
    let rest = css.replace(TemplateTheme.COMMENT, '')

    if (rest.includes('\\')) {
      return left({
        code: 'TEMPLATE_CSS_ESCAPE',
        detail: 'a backslash is not accepted in the CSS',
      })
    }
    if (/@import/i.test(rest)) {
      return left({
        code: 'TEMPLATE_CSS_IMPORT',
        detail: '@import is not accepted',
      })
    }

    const dark = `:root[data-template="${id}"].dark`
    const allowed = new Set([`:root[data-template="${id}"]`, dark])
    const darkBodies: Array<string> = []

    for (;;) {
      if (!rest.trim()) break

      const block = TemplateTheme.BLOCK.exec(rest)
      if (!block) {
        return left({
          code: 'TEMPLATE_CSS_STRUCTURE',
          detail: 'only simple blocks (selector { declarations }) are accepted',
        })
      }
      rest = rest.slice(block[0].length)

      const selector = (block[1] ?? '').trim().replaceAll("'", '"')
      const body = block[2] ?? ''

      const checked = TemplateTheme.block(selector, body, allowed, fontFiles)
      if (checked) return left(checked)
      if (selector === dark) darkBodies.push(body)
    }

    const system = darkBodies.map(
      (body) =>
        `\n@media (prefers-color-scheme: dark) {\n  :root[data-template="${id}"]:not(.light) {${body}}\n}`,
    )
    return right(
      css.replaceAll('./fonts/', `/templates/${id}/fonts/`) + system.join(''),
    )
  }

  private static block(
    selector: string,
    body: string,
    allowed: ReadonlySet<string>,
    fontFiles: ReadonlySet<string>,
  ): TemplateThemeError | null {
    if (selector === '@font-face')
      return TemplateTheme.fontFace(body, fontFiles)

    if (!allowed.has(selector)) {
      return {
        code: 'TEMPLATE_CSS_SELECTOR',
        detail: `selector outside the allowed ones: ${selector}`,
      }
    }

    for (const declaration of TemplateTheme.declarations(body)) {
      const [property, value] = declaration
      if (
        property === 'color-scheme' &&
        TemplateTheme.COLOR_SCHEME.test(value)
      ) {
        continue
      }
      if (!TemplateTheme.VARIABLE.test(property)) {
        return {
          code: 'TEMPLATE_CSS_DECLARATION',
          detail: `only CSS variables are accepted: ${property}`,
        }
      }
      if (/url\s*\(|expression\s*\(|[<>@]/i.test(value)) {
        return {
          code: 'TEMPLATE_CSS_URL',
          detail: `value not accepted in ${property}`,
        }
      }
    }

    return null
  }

  private static fontFace(
    body: string,
    fontFiles: ReadonlySet<string>,
  ): TemplateThemeError | null {
    for (const [property, value] of TemplateTheme.declarations(body)) {
      if (!TemplateTheme.FONT_FACE_PROPERTIES.has(property)) {
        return {
          code: 'TEMPLATE_CSS_DECLARATION',
          detail: `property not accepted in @font-face: ${property}`,
        }
      }
      if (property !== 'src') continue

      const urls = (value.match(TemplateTheme.ANY_URL) ?? []).length
      const files = [...value.matchAll(TemplateTheme.FONT_URL)]
      if (files.length !== urls) {
        return {
          code: 'TEMPLATE_CSS_URL',
          detail: 'url() only accepts ./fonts/<file>',
        }
      }
      for (const file of files) {
        if (!fontFiles.has(file[2] ?? '')) {
          return {
            code: 'TEMPLATE_CSS_URL',
            detail: `font not declared in the manifest: ${file[2]}`,
          }
        }
      }
    }

    return null
  }

  /** `prop: value` pairs of a block body; empty declarations are skipped. */
  private static declarations(body: string): Array<[string, string]> {
    const pairs: Array<[string, string]> = []
    for (const part of body.split(';')) {
      const text = part.trim()
      if (!text) continue

      const colon = text.indexOf(':')
      if (colon < 0) {
        pairs.push([text, ''])
        continue
      }
      pairs.push([text.slice(0, colon).trim(), text.slice(colon + 1).trim()])
    }
    return pairs
  }
}
