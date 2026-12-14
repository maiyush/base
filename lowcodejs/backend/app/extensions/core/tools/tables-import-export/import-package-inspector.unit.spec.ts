import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { fromContainer } from '#tests/di-fixtures'
import { exportedField, packagedTable } from '#tests/table-package-fixtures'

import type { ExportedField } from './export-table.types'
import ImportPackageInspectorService from './import-package-inspector.service'
import type { NormalizedPackage, PackagedTable } from './import-table.types'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/**
 * The import's only limit was the controller's 50 MB `bodyLimit`. There was no
 * ceiling for tables, fields or rows: a dense JSON becomes hundreds of
 * thousands of documents in `Field` and one collection per table.
 */
describe('ImportPackageInspector package limits', () => {
  // The real graph, through the same production registry (`di-registry`).
  const inspector = fromContainer<ImportPackageInspectorService>(
    ImportPackageInspectorService,
  )

  function field(index: number): ExportedField {
    return exportedField({ name: `Campo ${index}`, slug: `campo-${index}` })
  }

  function table(index: number, fields: ExportedField[]): PackagedTable {
    return packagedTable({
      slug: `tabela-${index}`,
      name: `Tabela ${index}`,
      structure: { fields },
    })
  }

  function pack(tables: PackagedTable[]): NormalizedPackage {
    return { tables, menus: [] }
  }

  it('accepts a package within the ceilings', () => {
    const pkg = pack([table(1, [field(1), field(2)])])
    expect(inspector().validate(t, pkg)).toBeNull()
  })

  it('rejects a package with too many tables', () => {
    const tables = Array.from({ length: 51 }, (_, i) => table(i, []))
    const error = inspector().validate(t, pack(tables))

    expect(error).not.toBeNull()
    expect(error?.code).toBe('PACKAGE_TOO_LARGE')
  })

  it('rejects a table with too many fields', () => {
    const fields = Array.from({ length: 301 }, (_, i) => field(i))
    const error = inspector().validate(t, pack([table(1, fields)]))

    expect(error).not.toBeNull()
    expect(error?.code).toBe('PACKAGE_TOO_LARGE')
  })

  it('rejects a package with too many rows', () => {
    const entry = table(1, [field(1)])
    entry.data = {
      totalRows: 100_001,
      rows: Array.from({ length: 100_001 }, () => ({ 'campo-1': 'x' })),
    }
    const error = inspector().validate(t, pack([entry]))

    expect(error).not.toBeNull()
    expect(error?.code).toBe('PACKAGE_TOO_LARGE')
  })
})
