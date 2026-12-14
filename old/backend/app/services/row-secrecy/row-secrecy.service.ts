import { FIELD_TYPE, FieldRules } from '@lowcodejs/shared'
import { RowValues } from '@lowcodejs/shared'
import type {
  Field,
  Row,
  Table,
  RowFieldGroupItem,
  RowPayloadEnvelope,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { PasswordContract } from '#services/password/password.contract'
/**
 * The mask is not a possible password value: the client returns exactly
 * these bullets when the field was not edited, and that is how `strip` knows it
 * "did not change".
 */
const PASSWORD_MASK = '••••••••'

/** Field types whose value is a populated user ref. */
const USER_REF_TYPES: ReadonlySet<string> = new Set([
  FIELD_TYPE.USER,
  FIELD_TYPE.CREATOR,
  FIELD_TYPE.UPDATER,
])

/**
 * The secret of a row: `TEXT_SHORT` fields with `PASSWORD` format.
 *
 * It left `RowService` — 31 methods, 42 consumers using 1 to 3 each
 * — because it is not persistence: it is the rule of what can go out in the response and what
 * goes into the database. Mixing the two things in a single facade was what produced the
 * asymmetry of sibling routes, some masking and others not.
 */
@Service()
export default class RowSecrecyService {
  constructor(private readonly password: PasswordContract) {}

  private passwordFields(fields: Field[]): Field[] {
    return fields.filter(FieldRules.isPasswordField)
  }

  /**
   * Every value that gets here comes from outside — request body, CSV row,
   * imported file row. No caller passes a document read from the database,
   * and that is why there is **no** exception for "already looks like a hash".
   *
   * There was: a value starting with `$2a$`/`$2b$` was left as is, "so as
   * not to re-hash a value that came back from the database in a partial update". The
   * path the exception described does not exist — the value that comes back from the database
   * comes back **masked**, and what handles it is the `PASSWORD_MASK` right above —, and
   * what it opened does exist: whoever knew any bcrypt hash (one from a
   * leak, one from another installation) sent it in the payload and wrote the
   * corresponding password without ever knowing it. From then on whoever knew the source password
   * got in.
   *
   * Without the exception, a user who picks `$2b$10$...` as a password stores the hash
   * of that, which is what they asked for.
   */
  async hashPasswords(
    payload: RowPayloadEnvelope | RowFieldGroupItem,
    fields: Field[],
  ): Promise<void> {
    for (const field of this.passwordFields(fields)) {
      const value = RowValues.nonEmptyText(payload[field.slug])
      if (value === null) continue
      if (value === PASSWORD_MASK) continue

      payload[field.slug] = await this.password.hash(value)
    }
  }

  /** `hashPasswords` of the whole body: top-level fields and the items of each group. */
  async hashRow(payload: RowPayloadEnvelope, table: Table): Promise<void> {
    await this.hashPasswords(payload, table.fields ?? [])

    // A FIELD_GROUP subfield password was stored in plain text.
    for (const group of table.groups ?? []) {
      const items = payload[group.slug]
      if (!RowValues.isList(items)) continue

      for (const item of items) {
        // The item arrives from the body, still without `_id`: `isRowDocument`
        // cannot be used here.
        if (RowValues.isGroupItem(item))
          await this.hashPasswords(item, group.fields)
      }
    }
  }

  /** Swaps the value of password fields for the mask before answering. */
  maskPasswords(row: Row | RowFieldGroupItem, fields: Field[]): void {
    for (const field of this.passwordFields(fields)) {
      if (row[field.slug]) row[field.slug] = PASSWORD_MASK
    }
  }

  /**
   * `maskPasswords` of the whole row: top-level fields plus the items of each
   * group. It exists because whoever answers a row of a table with FIELD_GROUP
   * needed to remember to mask two levels, and the fallbacks of
   * `row/group/*` returned the raw parent row — with the bcrypt inside.
   */
  maskRow(row: Row, table: Table): void {
    this.maskPasswords(row, table.fields ?? [])

    for (const group of table.groups ?? []) {
      for (const item of RowValues.items(row[group.slug])) {
        if (RowValues.isRowDocument(item))
          this.maskPasswords(item, group.fields)
      }
    }
  }

  /**
   * Drops the `email` of the user refs (creator, updater, USER field, top
   * level and group items). For the visitor without a session on a public
   * table: the e-mail of who created or is cited in the row is not public
   * data, only the name (develop audit 2026-10-26; the same rule as the
   * `owner` in `tables/show`).
   */
  stripUserEmails(row: Row, table: Table): void {
    this.stripEmailsOf(row, table.fields ?? [])

    for (const group of table.groups ?? []) {
      for (const item of RowValues.items(row[group.slug])) {
        if (RowValues.isRowDocument(item))
          this.stripEmailsOf(item, group.fields)
      }
    }
  }

  private stripEmailsOf(row: Row | RowFieldGroupItem, fields: Field[]): void {
    const slugs = new Set(['creator', 'updater'])
    for (const field of fields) {
      if (USER_REF_TYPES.has(field.type)) slugs.add(field.slug)
    }

    for (const slug of slugs) {
      for (const ref of RowValues.objectItems(RowValues.itemsOf(row[slug])))
        Reflect.deleteProperty(ref, 'email')
    }
  }

  /**
   * Removes from the payload the password fields that are absent or came back masked:
   * the mask coming back means "did not change". `null` and `""` erase the password (the
   * empty one becomes `null`).
   */
  stripMaskedPasswords(
    payload: RowPayloadEnvelope | RowFieldGroupItem,
    fields: Field[],
  ): void {
    for (const field of this.passwordFields(fields)) {
      const value = payload[field.slug]
      if (value === undefined || value === PASSWORD_MASK) {
        delete payload[field.slug]
        continue
      }
      // `null` and `""` are the explicit request to erase the password: before they were
      // discarded as "did not change" and the hash stayed.
      if (value === '') payload[field.slug] = null
    }
  }
}
