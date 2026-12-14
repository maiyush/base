import { describe, expect, it } from 'vitest'

import { Generate } from '#scripts/openapi/generate'

/**
 * The generated file imports the helper class only when it calls it and registers each
 * error component once; an unused import or a duplicate schema id breaks the
 * kernel boot.
 */
describe('Generate', () => {
  describe('renderHelperImports', () => {
    it('imports the helper class when the body calls it', () => {
      expect(
        Generate.renderHelperImports(
          'OpenApiResponse.detail(x); OpenApiResponse.open("ok")',
        ),
      ).toBe("import { OpenApiResponse } from '#core/openapi/response';")
    })

    it('imports nothing when the body calls no helper', () => {
      expect(Generate.renderHelperImports('const a = 1')).toBe('')
    })

    it('does not take a bare call for the helper class', () => {
      expect(Generate.renderHelperImports('detail(x)')).toBe('')
    })
  })

  describe('renderErrorSchemas', () => {
    it('lists each status and code set once, with sorted codes', () => {
      const body = [
        "buildErrorResponse(404, ['TABLE_NOT_FOUND', 'ROW_NOT_FOUND'])",
        "buildErrorResponse(404, ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'])",
        "buildErrorResponse(403, ['FORBIDDEN'])",
      ]
        .join('\n')
        .replaceAll("'", '"')

      const rendered = Generate.renderErrorSchemas(body)

      expect(rendered.match(/errorSchema\(404,/g)).toHaveLength(1)
      expect(rendered).toContain(
        'errorSchema(404, ["ROW_NOT_FOUND","TABLE_NOT_FOUND"])',
      )
      expect(rendered).toContain('errorSchema(403, ["FORBIDDEN"])')
    })
  })
})
