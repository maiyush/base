import { FIELD_TYPE, TitleFields } from '@lowcodejs/shared'
import type { RowPayload, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { type Locale, I18nText } from '#core/i18n'
import FieldValidationService from '#services/field-validation/field-validation.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import { JobFailure } from '#services/queue-worker/queue-worker.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type { GuardEvalContext } from '#services/row-access-guard/row-access-guard.service'
import type {
  RowNativeKey,
  RowValidationErrors,
} from '#services/row-payload-validator/row-payload-validator.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import SlugService from '#services/slug/slug.service'

/**
 * What comes out of preparing an import row.
 *
 * Three outcomes, not an exception: an import processes thousands of rows and
 * needs to go on after refusing one. The caller decides whether it counts as
 * skipped, accumulates the error in a report or aborts the batch.
 */
export type RowBulkWriteOutcome =
  | { ok: true; data: RowPayload }
  | { ok: false; kind: 'denied'; message: string }
  | { ok: false; kind: 'invalid'; errors: RowValidationErrors }

export type RowBulkWriteInput = {
  readonly table: Table
  /** The payload already coerced to the field types. Mutated by the sanitization. */
  readonly data: RowPayload
  /** Who fired the import. It is the actor of the access decisions. */
  readonly actorUserId?: string
  /** Resolved **once** by the caller: it is a query by itself. */
  readonly context: GuardEvalContext
  /** Natives the caller legitimately fills (`creator`, for example). */
  readonly allowNative?: ReadonlyArray<RowNativeKey>
  readonly isOwner?: boolean
  readonly isAdministrator?: boolean
  /** The language of the refusal sentences: that of the job owner (`i18n.md` §3). */
  readonly locale: Locale
}

/**
 * The single "bulk row creation" path.
 *
 * There was one creation path per importer -- CSV, file batch,
 * spreadsheet and the relation resolver --, and each applied a different subset
 * of the guards. All did `validatePayload` and `composeSanitize`;
 * **none** called `composeWriteDecision`, and **none** ran the validation rules
 * configured on the table. That is: a row guard that denies
 * writing was respected by the screen and ignored by the import, and an
 * `IS_UNIQUE` rule applied in the form and not in the CSV.
 *
 * The sequence here is the same as `row/rows/create`, in the same order, and it is the only
 * place where it lives for import.
 *
 * **What is left out, on purpose:**
 *
 * - `beforeSave`/`afterSave`. An import runs a script per row times the size
 *   of the file, and a `beforeSave` that queries the database turns an import of
 *   10 thousand rows into 10 thousand queries -- besides, the script is the code of whoever
 *   configured the table, and the imported package may not be theirs. A decision of the
 *   product owner in the 2026-09-23 audit.
 *
 * The `sharedRowSlug` goes in (step 6 of the impl): `listSlugs` runs once per
 * import, cached by the `context`, and not per row.
 */
@Service()
export default class RowBulkWriteService {
  constructor(
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly fieldValidation: FieldValidationService,
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly slugService: SlugService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The `sharedRowSlug` values already used, per import. The `context` is resolved once
   * per run by the caller, so it serves as a key: `listSlugs` (a
   * `distinct` on the collection) runs once per import, not per row, and the
   * slugs generated in the batch itself go into the set.
   */
  private readonly takenSlugs = new WeakMap<GuardEvalContext, Set<string>>()

  /**
   * Prepares a row for `rowService.create`, or says why it does not go in.
   *
   * It does not write: the caller writes, since it is the one who knows whether the write is one by
   * one, in batch, or inside a transaction.
   */
  async prepareCreate(input: RowBulkWriteInput): Promise<RowBulkWriteOutcome> {
    const { table, data, actorUserId, context } = input
    const tableId = String(table._id)

    // 1. The row guard decides **before** any work. It was the step
    //    missing in all importers: whoever could not create through the screen
    //    created through the CSV.
    const decision = await this.rowAccessGuard.composeWriteDecision(
      tableId,
      null,
      context,
      table,
      data,
      'create',
    )
    if (decision.decision === 'deny') {
      return {
        ok: false,
        kind: 'denied',
        message:
          decision.reason ?? this.i18n.t(input.locale, 'http.access_denied'),
      }
    }

    // 2. Sanitizes: without this, a visibility column in the file goes in raw and
    //    the row is born at a level the importer cannot see.
    const sanitized = await this.rowAccessGuard.composeSanitize(
      tableId,
      data,
      context,
      table,
      'create',
      null,
    )
    Object.assign(data, sanitized)

    // 3. A field hidden in the form for the actor is not written by the file:
    //    the import cannot be the service door to what the screen closes.
    const hidden = await this.fieldVisibility.hiddenSlugs({
      fields: table.fields,
      context: 'form',
      userId: actorUserId,
      isOwner: input.isOwner,
      isAdministrator: input.isAdministrator,
    })
    this.fieldVisibility.project(data, hidden)

    // 4. Payload shape against the table fields.
    const shapeErrors = await this.rowService.validatePayload(
      data,
      table.fields,
      table.groups,
      { allowNative: input.allowNative, locale: input.locale },
    )
    if (shapeErrors) return { ok: false, kind: 'invalid', errors: shapeErrors }

    // 5. The rules configured on the table -- `IS_UNIQUE`, `EMAIL_EXISTS` and the
    //    others. They did not run in any import either: the rule applied in the
    //    form and did not apply in the file, which is where volume comes in.
    const ruleErrors = await this.fieldValidation.validate(data, table, {
      locale: input.locale,
    })
    if (ruleErrors) return { ok: false, kind: 'invalid', errors: ruleErrors }

    // 6. Sharing slug, as in `row/rows/create`: an imported row
    //    was born without it and the `by-slug` link did not find it.
    const slugField = TitleFields.rowSlugField({
      layoutFieldsTitle: table.layoutFields?.title,
      rowSlugFieldId: table.rowSlugFieldId,
      fields: table.fields ?? [],
    })
    // A FILE field never generates a slug: the value is the list of Storage ids, and
    // `String([...])` would produce the ObjectId hex as the record slug.
    if (
      slugField &&
      slugField.type !== FIELD_TYPE.FILE &&
      data[slugField.slug]
    ) {
      let taken = this.takenSlugs.get(context)
      if (!taken) {
        taken = new Set(await this.rowService.listSlugs(table))
        this.takenSlugs.set(context, taken)
      }
      const slug = this.slugService.unique(
        this.slugService.sourceText(data[slugField.slug]),
        [...taken],
      )
      taken.add(slug)
      data.sharedRowSlug = slug
    }

    await this.secrecy.hashPasswords(data, table.fields)

    return { ok: true, data }
  }

  /**
   * `prepareCreate` for whoever aborts the row instead of counting it: returns the
   * ready payload or raises `JobFailure` with `deniedCode`, or with
   * `invalidCode` and the per-field errors. Only the workers call it. The spreadsheet and file batch importers only
   * differed in the codes; the CSV one counts the row and goes on in `prepareCreate`.
   */
  async prepareCreateOrThrow(
    input: RowBulkWriteInput,
    codes: { readonly deniedCode: string; readonly invalidCode: string },
  ): Promise<RowPayload> {
    const prepared = await this.prepareCreate(input)

    if (!prepared.ok && prepared.kind === 'denied') {
      throw new JobFailure(
        I18nText.untranslated(prepared.message),
        codes.deniedCode,
      )
    }

    if (!prepared.ok) {
      throw JobFailure.ofFieldErrors(prepared.errors, codes.invalidCode)
    }

    return prepared.data
  }
}
