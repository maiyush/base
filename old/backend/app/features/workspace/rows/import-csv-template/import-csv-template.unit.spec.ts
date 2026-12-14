import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import WorkspaceRowImportCsvTemplateUseCase from '#features/workspace/rows/import-csv-template/import-csv-template.use-case'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { provide } from '#tests/di-fixtures'

// Both questions are pure: the use-case starts without the I/O dependencies.
const useCase = configureServiceTest({
  service: WorkspaceRowImportCsvTemplateUseCase,
  mocks: [provide(TableRepository, {}), provide(CsvExportService, {})],
})

function isTemplateField(field: Field): boolean {
  return useCase.isTemplateField(field)
}

function templateExample(field: Field): string {
  return useCase.templateExample(field)
}

/**
 * The import template came only with the header and with columns the import
 * ignores (file, fields group, HTML, reaction, rating).
 */
describe('import CSV template', () => {
  it('leaves out the types the import does not read', () => {
    const fora = [
      FieldFactory.makeFileField(),
      FieldFactory.makeFieldGroupField('itens'),
      FieldFactory.makeTextShortField({
        type: FIELD_TYPE.HTML_CONTENT,
        format: null,
      }),
      FieldFactory.makeReactionField(),
      FieldFactory.makeEvaluationField(),
      FieldFactory.makeTextShortField({ native: true }),
      FieldFactory.makeTextShortField({ trashed: true }),
    ]
    for (const field of fora) expect(isTemplateField(field)).toBe(false)
  })

  it('keeps USER and USER_GROUP, which become importable', () => {
    expect(isTemplateField(FieldFactory.makeUserField())).toBe(true)
    expect(
      isTemplateField(
        FieldFactory.makeUserField({ type: FIELD_TYPE.USER_GROUP }),
      ),
    ).toBe(true)
  })

  it('an example per type and format, in the shape the import reads', () => {
    expect(templateExample(FieldFactory.makeTextShortField())).toBe('Exemplo')
    expect(
      templateExample(
        FieldFactory.makeTextShortField({ format: FIELD_FORMAT.DECIMAL }),
      ),
    ).toBe('1234,56')
    expect(
      templateExample(
        FieldFactory.makeTextShortField({ format: FIELD_FORMAT.INTEGER }),
      ),
    ).toBe('10')
    expect(
      templateExample(
        FieldFactory.makeTextShortField({ format: FIELD_FORMAT.EMAIL }),
      ),
    ).toBe('nome@exemplo.com')
    expect(templateExample(FieldFactory.makeTextLongField())).toBe('Exemplo')
    expect(templateExample(FieldFactory.makeDateField())).toBe('31/12/2026')
    expect(
      templateExample(
        FieldFactory.makeDateField({
          format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
        }),
      ),
    ).toBe('31/12/2026 14:30:00')
    expect(
      templateExample(
        FieldFactory.makeDropdownField([
          { id: 'a', label: 'Aberto', color: null },
          { id: 'b', label: 'Fechado', color: null },
        ]),
      ),
    ).toBe('Aberto')
    expect(
      templateExample(
        FieldFactory.makeCategoryField([
          { id: 'c1', label: 'Comercial', children: [] },
        ]),
      ),
    ).toBe('Comercial')
    expect(templateExample(FieldFactory.makeUserField())).toBe('')
  })
})
