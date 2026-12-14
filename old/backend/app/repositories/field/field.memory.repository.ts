import type { Dropdown, Field as FieldRecord } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import type { FieldGroupRef } from '#domain/field/field.entity'
import { Field } from '#domain/field/field.entity'
import { FIELD_MODEL } from '#models/field'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'

import type {
  FieldOpening,
  FieldRelationshipTarget,
  FieldScope,
} from './field.repository'
import { FieldRepository } from './field.repository'

/**
 * `FieldRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference. A new field takes the stored defaults
 * of the model, as the insert does.
 */
export class FieldMemoryRepository extends FieldRepository {
  private readonly rows = new Map<string, FieldRecord>()
  private readonly specs = ModelRegistry.storedFields(FIELD_MODEL)
  private sequence = 0
  private clock = 0

  /** A field as stored, for the spec to arrange. */
  seed(field: FieldRecord): void {
    this.rows.set(field._id, structuredClone(field))
  }

  /** Every stored field, in insertion order, for the spec to assert. */
  all(): FieldRecord[] {
    return [...this.rows.values()].map((row) => structuredClone(row))
  }

  // ── Route (entity) ────────────────────────────────────────

  async findInScope(
    scope: FieldScope,
    id: string,
    options: { readonly includeTrashed?: boolean } = {},
  ): Promise<Field | null> {
    const found = await this.detailInScope(scope, id, options)
    if (!found) return null
    return Field.restore(found)
  }

  async detailInScope(
    scope: FieldScope,
    id: string,
    options: { readonly includeTrashed?: boolean } = {},
  ): Promise<FieldRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    if (!options.includeTrashed && row.trashed) return null
    if (!scope.fields.some((item) => item._id === row._id)) return null
    return structuredClone(row)
  }

  async save(field: Field): Promise<FieldRecord | null> {
    return this.patch(field.id, field.changes())
  }

  // ── Writes by intention ───────────────────────────────────

  async open(opening: FieldOpening): Promise<FieldRecord> {
    const now = this.tick()
    this.sequence += 1
    const doc = ModelCast.applyDefaults(this.specs, {
      ...ModelCast.strictDocument(this.specs, { ...opening }),
      _id: this.sequence.toString(16).padStart(24, 'f'),
      createdAt: now,
      updatedAt: now,
    })
    const field = ModelEntity.toEntity<FieldRecord>(this.specs, doc, {
      derive: FIELD_MODEL.derive,
    })
    this.rows.set(field._id, structuredClone(field))
    return structuredClone(field)
  }

  async openMany(
    openings: ReadonlyArray<FieldOpening>,
  ): Promise<FieldRecord[]> {
    const fields: FieldRecord[] = []
    for (const opening of openings) fields.push(await this.open(opening))
    return fields
  }

  async assignGroup(
    id: string,
    group: FieldGroupRef,
  ): Promise<FieldRecord | null> {
    return this.patch(id, { group })
  }

  async setRelationship(
    id: string,
    relationship: FieldRecord['relationship'],
    options: { readonly multiple?: boolean } = {},
  ): Promise<void> {
    this.required(id, { relationship, multiple: options.multiple })
  }

  async retargetRelationship(
    id: string,
    target: FieldRelationshipTarget,
    whole: boolean,
  ): Promise<FieldRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    let relationship = { ...target }
    if (!whole && row.relationship)
      relationship = { ...row.relationship, ...target }
    return this.patch(id, { relationship })
  }

  async followTableSlug(tableId: string, slug: string): Promise<void> {
    for (const row of this.rows.values()) {
      if (row.relationship?.table?._id !== tableId) continue
      this.patch(row._id, {
        relationship: {
          ...row.relationship,
          table: { ...row.relationship.table, slug },
        },
      })
    }
  }

  async writeDropdown(
    id: string,
    dropdown: ReadonlyArray<Dropdown>,
  ): Promise<FieldRecord | null> {
    return this.patch(id, { dropdown: structuredClone([...dropdown]) })
  }

  async addDropdownOption(
    id: string,
    option: Dropdown,
  ): Promise<FieldRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    const current = row.dropdown ?? []
    if (current.some((item) => item.label === option.label)) return null
    return this.patch(id, { dropdown: [...current, { ...option }] })
  }

  async markTrashed(id: string, at: Date): Promise<void> {
    this.required(id, { trashed: true, trashedAt: at })
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  async deleteMany(ids: ReadonlyArray<string>): Promise<void> {
    for (const id of ids) this.rows.delete(id)
  }

  // ── Reads (response shape) ────────────────────────────────

  async findActiveById(id: string): Promise<FieldRecord | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return structuredClone(row)
  }

  async isMultiple(id: string): Promise<boolean> {
    return Boolean(this.rows.get(id)?.multiple)
  }

  async hasRelationship(id: string): Promise<boolean> {
    return Boolean(this.rows.get(id)?.relationship)
  }

  async activeIdsPointingTo(tableId: string): Promise<string[]> {
    return [...this.rows.values()]
      .filter((row) => row.relationship?.table?._id === tableId)
      .filter((row) => row.trashed !== true)
      .map((row) => row._id)
  }

  // ── Rows ──────────────────────────────────────────────────

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  /** The stored field with `changes` (a key `undefined` is not written), or `null`. */
  private patch(
    id: string,
    changes: Readonly<Record<string, unknown>>,
  ): FieldRecord | null {
    const row = this.rows.get(id)
    if (!row) return null
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) continue
      Object.assign(row, { [key]: structuredClone(value) })
    }
    row.updatedAt = this.tick()
    return structuredClone(row)
  }

  /** `patch` on a field that must exist: its absence is a defect. */
  private required(
    id: string,
    changes: Readonly<Record<string, unknown>> = {},
  ): FieldRecord {
    const patched = this.patch(id, changes)
    if (!patched) throw new Error('Documento esperado nao existe')
    return patched
  }
}
