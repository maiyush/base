import type {
  Field,
  RowFormattableValue,
  RowInferredValue,
  RowPayloadValue,
  RowReadableDocument,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import FieldValueExportService from '#services/field/internal/field-value-export/field-value-export.service'
import type {
  FieldExportContext,
  FieldValueFormatContext,
} from '#services/field/internal/field-value-export/field-value-export.service'
import FieldValueImportService from '#services/field/internal/field-value-import/field-value-import.service'
import type { RelationshipValueResolver } from '#services/field/internal/field-value-import/field-value-import.service'
import FieldValueReaderService from '#services/field/internal/field-value-reader/field-value-reader.service'
import type { FieldType } from '#services/field/internal/field-value-reader/field-value-reader.service'

export type {
  FieldExportContext,
  FieldValueFormatContext,
} from '#services/field/internal/field-value-export/field-value-export.service'
export type { RelationshipValueResolver } from '#services/field/internal/field-value-import/field-value-import.service'
export type { FieldType } from '#services/field/internal/field-value-reader/field-value-reader.service'

/**
 * The facade of a field value in the rows (6.21): it only delegates. Reading the value
 * from the document stays in `FieldValueReaderService`; the spreadsheet cell that
 * goes back to a value, in `FieldValueImportService`; the value that comes out as CSV
 * text, in `FieldValueExportService`. The three are `internal/`
 * (`architecture.md` §3.1). No persistence: the record rules belong to the
 * `Field` entity; writing, to `FieldRepository`. Concrete, no contract:
 * it is not external I/O.
 */
@Service()
export default class FieldService {
  constructor(
    private readonly reader: FieldValueReaderService,
    private readonly importer: FieldValueImportService,
    private readonly exporter: FieldValueExportService,
  ) {}

  typeOf(fields: Field[], slug: string): FieldType | undefined {
    return this.reader.typeOf(fields, slug)
  }

  read(doc: RowReadableDocument, slug: string): RowInferredValue {
    return this.reader.read(doc, slug)
  }

  infer(value: RowInferredValue): RowInferredValue {
    return this.reader.infer(value)
  }

  readString(value: RowFormattableValue): string {
    return this.reader.readString(value)
  }

  toIdList(input: RowFormattableValue): string[] {
    return this.reader.toIdList(input)
  }

  coerce(
    raw: string,
    field: Field,
    resolveRelationship?: RelationshipValueResolver,
    timeZone?: string,
  ): RowPayloadValue | undefined {
    return this.importer.coerce(raw, field, resolveRelationship, timeZone)
  }

  format(
    value: RowFormattableValue,
    context?: FieldValueFormatContext,
  ): string {
    return this.exporter.format(value, context)
  }

  formatForExport(
    value: RowFormattableValue,
    field: Field,
    context?: FieldExportContext,
  ): string {
    return this.exporter.formatForExport(value, field, context)
  }
}
