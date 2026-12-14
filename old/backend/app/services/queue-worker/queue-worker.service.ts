import {
  MATERIALIZATION_REFUSAL,
  RELATIONSHIP_REFUSAL,
  Slug,
  TABLE_ID_DENIAL,
} from '@lowcodejs/shared'
import type {
  RelationshipLinkRefusal,
  RelationshipMaterializeRefusal,
  TableIdDenial,
  TableProvisionRefusal,
} from '@lowcodejs/shared'
import { UnrecoverableError, type Job, type Worker } from 'bullmq'
import { getInstanceByToken } from 'fastify-decorators'
import type { Namespace } from 'socket.io'

import { type Locale, type Message, I18nText } from '#core/i18n'
import { logger } from '#core/logger'
import type { z } from '#core/validator'
import { validationFieldErrors } from '#core/validator'
import type { WriteRefusal } from '#core/write-refusal'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import I18nService from '#services/i18n/i18n.service'

/**
 * An expected failure of a queue job (import, file batch): the fact the
 * worker publishes (`domain.md` §2, "failure that outlives the request"): the
 * `code`, which goes in the error event `cause`, and the i18n key (`failure`),
 * translated only on publication, in the job owner language; per field, `errors`
 * goes into the row report.
 *
 * It is not `HTTPException` (DECISIONS #58): the job answers no request
 * at all, and the service that runs it does not build an HTTP response.
 */
export class JobFailure extends Error {
  constructor(
    readonly failure: Message,
    readonly code: string,
    readonly errors?: Readonly<Record<string, Message>>,
  ) {
    super(code)
    this.name = 'JobFailure'
  }

  private static readonly BY_LINK_REFUSAL = {
    [RELATIONSHIP_REFUSAL.SELF_LINK]: (): JobFailure =>
      new JobFailure('http.relationship_self_link', 'RELATIONSHIP_SELF_LINK'),
    [RELATIONSHIP_REFUSAL.LINK_DUPLICATE]: (): JobFailure =>
      new JobFailure(
        'http.relationship_link_duplicate',
        'RELATIONSHIP_LINK_DUPLICATE',
      ),
    [RELATIONSHIP_REFUSAL.SOURCE_LIMIT]: (): JobFailure =>
      new JobFailure(
        'http.relationship_side_single',
        'RELATIONSHIP_SOURCE_LIMIT',
      ),
    [RELATIONSHIP_REFUSAL.TARGET_LIMIT]: (): JobFailure =>
      new JobFailure(
        'http.relationship_side_single',
        'RELATIONSHIP_TARGET_LIMIT',
      ),
    [RELATIONSHIP_REFUSAL.SOURCE_MAX]: (): JobFailure =>
      new JobFailure('http.relationship_side_max', 'RELATIONSHIP_SOURCE_MAX'),
    [RELATIONSHIP_REFUSAL.TARGET_MAX]: (): JobFailure =>
      new JobFailure('http.relationship_side_max', 'RELATIONSHIP_TARGET_MAX'),
  } satisfies Record<RelationshipLinkRefusal, () => JobFailure>

  /**
   * The table access denial as a job fact: the same `code` and the same
   * key the route answers (`#features/_shared.access-refusal`); the hidden
   * table answers as missing (`backend.md` §4.6).
   */
  private static readonly BY_TABLE_ID_DENIAL = {
    [TABLE_ID_DENIAL.UNAUTHENTICATED]: (): JobFailure =>
      new JobFailure('http.user_not_authenticated', 'AUTHENTICATION_REQUIRED'),
    [TABLE_ID_DENIAL.NO_USER]: (): JobFailure =>
      new JobFailure('common.user_not_found', 'FORBIDDEN'),
    [TABLE_ID_DENIAL.USER_NOT_ACTIVE]: (): JobFailure =>
      new JobFailure('http.user_not_active', 'USER_NOT_ACTIVE'),
    [TABLE_ID_DENIAL.INSUFFICIENT_PERMISSIONS]: (): JobFailure =>
      new JobFailure(
        'http.insufficient_permissions',
        'INSUFFICIENT_PERMISSIONS',
      ),
    [TABLE_ID_DENIAL.TABLE_REQUIRED]: (): JobFailure =>
      new JobFailure('http.table_required', 'TABLE_REQUIRED'),
    [TABLE_ID_DENIAL.TABLE_HIDDEN]: (): JobFailure =>
      new JobFailure('common.table_not_found', 'TABLE_NOT_FOUND'),
    [TABLE_ID_DENIAL.TABLE_NOT_FOUND]: (): JobFailure =>
      new JobFailure('common.table_not_found', 'TABLE_NOT_FOUND'),
  } satisfies Record<TableIdDenial, () => JobFailure>

  static ofTableIdDenial(denial: TableIdDenial): JobFailure {
    return JobFailure.BY_TABLE_ID_DENIAL[denial]()
  }

  /**
   * The table provisioning refusal (`Table.provisionRefusal`) as a job fact: the table or
   * field slug, with the same `code` the route answers.
   */
  static ofTableProvision(refusal: TableProvisionRefusal): JobFailure {
    if (refusal.code === 'UNSAFE_FIELD_SLUG') {
      return new JobFailure('http.invalid_field_slug', 'INVALID_FIELD_SLUG', {
        slug: I18nText.untranslated(Slug.UNSAFE_REASON),
      })
    }
    let reason = Slug.UNSAFE_REASON
    if (refusal.code === 'INVALID_TABLE_SLUG') reason = refusal.reason
    return new JobFailure('http.invalid_table_slug', 'INVALID_TABLE_SLUG', {
      slug: I18nText.untranslated(reason),
    })
  }

  /** The relationship materialization refusal as a job fact. */
  static ofMaterialization(
    refusal: RelationshipMaterializeRefusal,
  ): JobFailure {
    // A target table the actor does not reach answers as missing.
    if (
      typeof refusal === 'object' &&
      refusal.denied !== TABLE_ID_DENIAL.TABLE_HIDDEN
    ) {
      return JobFailure.ofTableIdDenial(refusal.denied)
    }
    if (typeof refusal === 'object') {
      return JobFailure.BY_MATERIALIZATION[
        MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND
      ]()
    }
    return JobFailure.BY_MATERIALIZATION[refusal]()
  }

  private static readonly BY_MATERIALIZATION = {
    [MATERIALIZATION_REFUSAL.CONFIG_MISSING]: (): JobFailure =>
      new JobFailure(
        'http.relationship_config_missing',
        'RELATIONSHIP_CONFIG_MISSING',
      ),
    [MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND]: (): JobFailure =>
      new JobFailure(
        'http.relationship_target_not_found',
        'RELATIONSHIP_TARGET_NOT_FOUND',
      ),
    [MATERIALIZATION_REFUSAL.MIRROR_SLUG_MISSING]: (): JobFailure =>
      new JobFailure('http.field_slug_required', 'INVALID_FIELD_SLUG', {
        slug: 'http.field_error_slug_required',
      }),
    [MATERIALIZATION_REFUSAL.MIRROR_SLUG_UNSAFE]: (): JobFailure =>
      new JobFailure('http.invalid_field_slug', 'INVALID_FIELD_SLUG', {
        slug: 'http.field_error_slug_reserved_chars',
      }),
  } satisfies Record<
    Exclude<RelationshipMaterializeRefusal, object>,
    () => JobFailure
  >

  /**
   * The row refused by the field validation: the sentences already come translated
   * (in the job owner language) and go on as they were written.
   */
  static ofFieldErrors(
    errors: Readonly<Record<string, string>>,
    code: string,
  ): JobFailure {
    return new JobFailure(
      I18nText.untranslated(Object.values(errors).join(' · ')),
      code,
      JobFailure.untranslatedErrors(errors),
    )
  }

  private static untranslatedErrors(
    errors: Readonly<Record<string, string>>,
  ): Record<string, Message> {
    return Object.fromEntries(
      Object.entries(errors).map(function ([field, text]) {
        return [field, I18nText.untranslated(text)]
      }),
    )
  }

  /**
   * The fact of an error caught in the job: the failure itself, the driver write
   * refusal as a fact, or `null` for the unknown (driver, network,
   * provider), which does not go out raw to the user (`backend.md` §5.5).
   */
  static of(error: unknown): JobFailure | null {
    if (error instanceof JobFailure) return error
    if (error instanceof WriteRefusalError) {
      return JobFailure.fromWriteRefusal(error.refusal)
    }
    return null
  }

  /**
   * The driver write refusal as a job fact: the same `code` and the same
   * key the route would answer (`#exceptions/handler`), without the HTTP status.
   */
  private static fromWriteRefusal(refusal: WriteRefusal): JobFailure {
    switch (refusal.kind) {
      case WRITE_REFUSAL.UNIQUE_VIOLATION:
        return new JobFailure(
          'http.row_unique_violation',
          'ROW_UNIQUE_VIOLATION',
        )
      case WRITE_REFUSAL.RELATIONSHIP_RESTRICT:
        return new JobFailure(
          'common.relationship_restrict',
          'RELATIONSHIP_RESTRICT',
        )
      case WRITE_REFUSAL.VALUE_REQUIRED:
        return new JobFailure('http.row_value_required', 'ROW_VALUE_REQUIRED')
      case WRITE_REFUSAL.VALUE_TYPE_MISMATCH:
        return new JobFailure(
          'http.row_value_type_mismatch',
          'ROW_VALUE_TYPE_MISMATCH',
        )
      case WRITE_REFUSAL.INVALID_PARAMETERS:
        return new JobFailure('http.invalid_page_limit', 'INVALID_PARAMETERS')
      case WRITE_REFUSAL.UNSUPPORTED_OPERATOR:
        return new JobFailure(
          {
            key: 'http.pg_unsupported_operator',
            params: { what: refusal.what },
          },
          'PG_UNSUPPORTED_OPERATOR',
        )
      case WRITE_REFUSAL.UNSUPPORTED_PATH:
        return new JobFailure(
          { key: 'http.pg_unsupported_path', params: { what: refusal.what } },
          'PG_UNSUPPORTED_PATH',
        )
      case WRITE_REFUSAL.FIELD_TYPE_INCOMPATIBLE:
        return new JobFailure(
          {
            key: 'http.field_type_change_incompatible',
            params: { column: refusal.column },
          },
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          { [refusal.column]: 'http.field_error_incompatible_values' },
        )
      case WRITE_REFUSAL.MODEL_VALIDATION:
        return new JobFailure(
          refusal.message,
          'MODEL_VALIDATION',
          JobFailure.untranslatedErrors(refusal.errors),
        )
      case WRITE_REFUSAL.INVALID_ID:
        return new JobFailure(
          { key: 'http.invalid_id', params: { value: refusal.value } },
          'INVALID_ID',
        )
      case WRITE_REFUSAL.RELATIONSHIP_LINK:
        return JobFailure.BY_LINK_REFUSAL[refusal.refusal]()
    }
  }
}

/**
 * Base of the BullMQ workers. Each worker repeated the same idempotent `start()`
 * + `stop()` pair, with its own `let cachedWorker`; the lifecycle is the
 * same, only the job changes.
 *
 * It is not a contract+impl pair: it is an abstract base for the impls, and the contract of
 * each worker lives in its own domain (`MailWorkerContract`, etc.).
 */
export abstract class QueueWorkerBase<TPayload = unknown> {
  // A base without a constructor (the subclasses declare it): resolved in the container.
  protected readonly i18n = getInstanceByToken(I18nService)

  protected worker: Worker<TPayload> | null = null

  /** Builds the worker. Called only once by `start()`. */
  protected abstract createWorker(): Worker<TPayload>

  /** Idempotent: repeated calls return the same worker. */
  start(): Worker<TPayload> {
    if (this.worker) return this.worker
    this.worker = this.createWorker()
    return this.worker
  }

  async stop(): Promise<void> {
    if (!this.worker) return
    await this.worker.close()
    this.worker = null
  }

  /**
   * Worker `completed`/`failed` log, with the attempt. `tag` is the log
   * prefix (`EmailWorker`, `FileBatchWorker`...).
   */
  protected logLifecycle(worker: Worker<TPayload>, tag: string): void {
    worker.on('completed', (job: Job<TPayload>): void => {
      logger.info(`[${tag}] Job ${job.id} processado`)
    })

    worker.on(
      'failed',
      (job: Job<TPayload> | undefined, error: Error): void => {
        logger.error(
          { detail: error.message },
          `[${tag}] Job ${job?.id} falhou (tentativa ${job?.attemptsMade ?? '?'}):`,
        )
      },
    )
  }

  /**
   * The worker socket namespace. It only exists after the socket starts
   * (`bin/server.ts`); that is why it is resolved per call, not in the constructor.
   */
  protected requireNamespace(
    socket: { namespace(): Namespace | null },
    label: string,
  ): Namespace {
    const namespace = socket.namespace()
    if (!namespace) throw new Error(`${label} nao inicializado`)
    return namespace
  }

  /**
   * The job payload checked by the queue validator. Redis returns JSON, and
   * the BullMQ generic proves nothing about it (`typescript.md` §2): a payload
   * outside the format fails the job, with the refused fields in the message, and without
   * a new attempt, because repeating the same JSON does not fix it
   * (https://docs.bullmq.io/patterns/stop-retrying-jobs).
   */
  protected payloadOf<Schema extends z.ZodType>(
    validator: Schema,
    job: Pick<Job<unknown>, 'id' | 'name' | 'data'>,
  ): z.infer<Schema> {
    const result = validator.safeParse(this.withLegacyActor(job.data))
    if (result.success) return result.data

    // The fields the validator refused go in the message: BullMQ's
    // `UnrecoverableError` takes no `cause`.
    throw new UnrecoverableError(
      `Payload inválido no job ${job.id ?? '?'} (${job.name}): ${JSON.stringify(validationFieldErrors(result.error))}`,
    )
  }

  /**
   * A job enqueued before the `userId` -> `actorUserId` rename may still be
   * in the queue on deploy: without this bridge it would fail validation. Remove when
   * no installation has a job older than that version.
   */
  private withLegacyActor(data: unknown): unknown {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return data
    }
    if ('actorUserId' in data || !('userId' in data)) return data
    const { userId, ...rest } = data
    return { ...rest, actorUserId: userId }
  }

  /**
   * Error event text: the job fact key (the same sentence the route
   * would answer) translated into the job owner language (`jobLocale`, `i18n.md`
   * §3), or the worker fallback. An unknown error does not go out raw.
   */
  protected errorMessage(
    locale: Locale,
    error: unknown,
    fallback: Message,
  ): string {
    const t = this.i18n.translator(locale)
    return t(JobFailure.of(error)?.failure ?? fallback)
  }

  /** Error event `cause`: the job fact `code`, or the fallback. */
  protected errorCause(error: unknown, fallback: string): string {
    return JobFailure.of(error)?.code ?? fallback
  }
}
