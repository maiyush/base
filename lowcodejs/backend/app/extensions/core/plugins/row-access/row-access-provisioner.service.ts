import { FIELD_TYPE, FieldPresets, TableSchemas } from '@lowcodejs/shared'
import type { Dropdown, Field, Table, TableSchema } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { Found } from '#repositories/shared/or-fail'
import { TableRepository } from '#repositories/table/table.repository'
import RowService from '#services/row/row.service'

import { asVisibilityArray } from './_shared.visibility'
import { RowAccessProvisionerContract } from './row-access-provisioner.contract'
import type { RowAccessSettings } from './settings-schema'

/** Colour of each default visibility value; a custom value falls back to grey. */
const VISIBILITY_COLORS: Readonly<Record<string, string>> = {
  PUBLIC: '#22c55e',
  INTERNAL: '#3b82f6',
  RESTRICTED: '#f59e0b',
  CONFIDENTIAL: '#ef4444',
}

@Service()
export default class RowAccessProvisionerService implements RowAccessProvisionerContract {
  constructor(
    private readonly rowRepo: RowService,
    private readonly rowStores: RowRepository,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
  ) {}

  /**
   * Payload of a field the guard creates: locked, without per-context permission
   * nor its own width, without a custom option.
   */
  private guardFieldPayload(
    partial: Parameters<typeof FieldPresets.create>[0],
  ): ReturnType<typeof FieldPresets.create> {
    return FieldPresets.create({
      permissions: null,
      widthInForm: null,
      widthInList: null,
      widthInDetail: null,
      tip: null,
      locked: true,
      allowCustomDropdownOptions: false,
      allowCreateRelationshipRecords: false,
      ...partial,
    })
  }

  private buildDropdownOptions(values: readonly string[]): Dropdown[] {
    return values.map((id) => ({
      id,
      label: id.charAt(0) + id.slice(1).toLowerCase(),
      color: VISIBILITY_COLORS[id] ?? '#6b7280',
    }))
  }

  private findFieldBySlug(
    populatedFields: Field[],
    slug: string,
  ): Field | null {
    return populatedFields.find((f) => f.slug === slug) ?? null
  }

  private async ensureDateField(
    t: Translate,
    populatedFields: Field[],
    slug: string,
    label: string,
  ): Promise<Either<HTTPException, { wasCreated: boolean; field: Field }>> {
    const existing = this.findFieldBySlug(populatedFields, slug)
    if (existing) {
      if (existing.type !== FIELD_TYPE.DATE) {
        return left(
          HTTPException.Conflict(
            t({ key: 'ext_core.row_guard_field_not_date', params: { slug } }),
            'ROW_GUARD_FIELD_INCOMPATIBLE',
          ),
        )
      }
      return right({ wasCreated: false, field: existing })
    }

    const created = await this.fields.open(
      this.guardFieldPayload({ name: label, slug, type: FIELD_TYPE.DATE }),
    )

    return right({ wasCreated: true, field: created })
  }

  private async ensureVisibilityField(
    t: Translate,
    populatedFields: Field[],
    settings: RowAccessSettings,
  ): Promise<Either<HTTPException, { wasCreated: boolean; field: Field }>> {
    const slug = settings.visibility.fieldSlug
    const existing = this.findFieldBySlug(populatedFields, slug)

    if (existing) {
      if (existing.type !== FIELD_TYPE.DROPDOWN) {
        return left(
          HTTPException.Conflict(
            t({
              key: 'ext_core.visibility_field_not_dropdown',
              params: { slug },
            }),
            'VISIBILITY_FIELD_INCOMPATIBLE',
          ),
        )
      }
      // Updates the dropdown options to reflect settings.values
      const existingByIds = new Map(
        (existing.dropdown ?? []).map((o) => [o.id, o]),
      )
      const defaultOpts = this.buildDropdownOptions(settings.visibility.values)
      const nextDropdown = defaultOpts.map(
        (opt) => existingByIds.get(opt.id) ?? opt,
      )

      const needsUpdate =
        (existing.dropdown ?? []).length !== nextDropdown.length ||
        !(existing.dropdown ?? []).every((o, i) => o.id === nextDropdown[i]?.id)

      if (needsUpdate) {
        const updated = await Found.orFail(
          this.fields.writeDropdown(existing._id, nextDropdown),
        )
        return right({ wasCreated: false, field: updated })
      }
      return right({ wasCreated: false, field: existing })
    }

    const created = await this.fields.open(
      this.guardFieldPayload({
        name: 'Visibilidade',
        slug,
        type: FIELD_TYPE.DROPDOWN,
        defaultValue: asVisibilityArray(settings.visibility.defaultValue),
        dropdown: this.buildDropdownOptions(settings.visibility.values),
      }),
    )

    return right({ wasCreated: true, field: created })
  }

  async provision(
    t: Translate,
    bound: Table,
    settings: RowAccessSettings,
  ): Promise<Either<HTTPException, { wasCreated: boolean }>> {
    // Renamed below with the post-update doc: the backfill needs the schema
    // that already knows the visibility field, otherwise the store built the old
    // way discards the `$set` (Mongo, strict) or refuses it (Postgres).
    let table = bound
    const populatedFields = table.fields

    const createdFields: Field[] = []

    // 0. Validates the USER_GROUP field referenced by fieldVisibility (does not create
    //    a field; the user creates it via "Criar Campo", here we only check the link).
    if (settings.fieldVisibility.enabled) {
      const slug = settings.fieldVisibility.fieldSlug ?? ''
      const field = this.findFieldBySlug(populatedFields, slug)
      if (!field) {
        return left(
          HTTPException.Conflict(
            t({ key: 'ext_core.visibility_field_missing', params: { slug } }),
            'ROW_GUARD_FIELD_VISIBILITY_MISSING',
          ),
        )
      }
      if (field.type !== FIELD_TYPE.USER_GROUP) {
        return left(
          HTTPException.Conflict(
            t({
              key: 'ext_core.visibility_field_not_user_groups',
              params: { slug },
            }),
            'ROW_GUARD_FIELD_VISIBILITY_INCOMPATIBLE',
          ),
        )
      }
    }

    // 1. Garante visibility field
    if (settings.visibility.enabled) {
      const result = await this.ensureVisibilityField(
        t,
        populatedFields,
        settings,
      )
      if (result.isLeft()) return result
      if (result.value.wasCreated) createdFields.push(result.value.field)
    }

    // 2. Ensures date-window fields (field-range mode)
    if (settings.dateWindow.mode === 'field-range') {
      const fieldsSoFar = [...populatedFields, ...createdFields]
      const fromResult = await this.ensureDateField(
        t,
        fieldsSoFar,
        settings.dateWindow.validFromSlug,
        'Valido a partir de',
      )
      if (fromResult.isLeft()) return fromResult
      if (fromResult.value.wasCreated)
        createdFields.push(fromResult.value.field)

      const untilResult = await this.ensureDateField(
        t,
        [...fieldsSoFar, ...createdFields],
        settings.dateWindow.validUntilSlug,
        'Valido ate',
      )
      if (untilResult.isLeft()) return untilResult
      if (untilResult.value.wasCreated)
        createdFields.push(untilResult.value.field)
    }

    // 3. Updates the table schema if something was created
    if (createdFields.length > 0) {
      const currentFieldIds = table.fields.map((f) => f._id)
      const allFields = [...populatedFields, ...createdFields]
      const addedIds = createdFields.map((f) => f._id)

      const newSchema = TableSchemas.of(allFields, table.groups)
      const mergedSchema: TableSchema = { ...table._schema, ...newSchema }

      // POST-update doc: with the old `updatedAt` the model cache hit and
      // served the schema without the freshly created guard fields.
      table = await Found.orFail(
        this.tables.writeFieldLayout(table._id, {
          fields: [...currentFieldIds, ...addedIds],
          schema: mergedSchema,
          fieldOrderList: [...(table.fieldOrderList ?? []), ...addedIds],
          fieldOrderForm: [...(table.fieldOrderForm ?? []), ...addedIds],
          fieldOrderFilter: [...(table.fieldOrderFilter ?? []), ...addedIds],
          fieldOrderDetail: [...(table.fieldOrderDetail ?? []), ...addedIds],
        }),
      )
      await this.rowStores.sync(table)
    }

    // 4. Backfill visibility (only if enabled).
    // Uses updateMany for a REAL backfill of ALL rows without the field.
    // Idempotent: rows that already have the field are not affected.
    if (settings.visibility.enabled) {
      const slug = settings.visibility.fieldSlug
      const defaultVal = asVisibilityArray(settings.visibility.defaultValue)
      const backfilled = await this.rowRepo.updateMany({
        table,
        filter: { [slug]: { $exists: false } },
        update: { $set: { [slug]: defaultVal } },
      })
      // The filter is by field path, so the refusal would only come from a slug that
      // opens an operator; it answers like the other refusals of this service.
      if (backfilled.isLeft()) {
        return left(ErrorTranslation.bulkFilterException(t, backfilled.value))
      }
    }

    return right({ wasCreated: createdFields.length > 0 })
  }
}
