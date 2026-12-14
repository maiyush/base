import type { Namespace, Server as SocketIOServer } from 'socket.io'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { z } from '#core/validator'
import type { JobResultContract } from '#services/job-result/job-result.contract'
import type {
  JwtDecoder,
  SocketAuthContract,
  SocketAuthOptions,
} from '#services/socket-auth/socket-auth.contract'
import { SocketNamespaceBase } from '#services/socket-namespace/socket-namespace.service'

/**
 * The wire events of the three job namespaces. They were three equal objects
 * (`CSV_IMPORT_EVENT`, `ROW_FILE_BATCH_EVENT`, `FILE_IMPORT_EVENT`); the client
 * listens to the same names on all three.
 */
export const JOB_ROOM_EVENT = {
  PROGRESS: 'progress',
  COMPLETED: 'completed',
  ERROR: 'error',
} as const

/** Failure of the whole job, the same format on all three namespaces (wire snake_case). */
export type JobErrorEvent = {
  job_id: string
  message: string
  cause: string
}

/** The final event of a job, kept for whoever joins the room late. */
export type StoredFinalEvent<TCompleted> =
  | { kind: 'completed'; event: TCompleted }
  | { kind: 'error'; event: JobErrorEvent }

/** What `join` needs from the job payload to prove ownership. */
export type JobRoomPayload = {
  readonly actorUserId: string
  readonly workspace?: { readonly _id: string } | null
}

/**
 * How long the outcome stays available for whoever joins late. The real
 * cap is smaller: `removeOnComplete: { count: 50 }` on the queue deletes the job before
 * that under load, and without the job there is no way to prove ownership.
 */
/** The `join` packet: the job id, short text (BullMQ generates a number as text). */
export const JobRoomJoinValidator = z.string().min(1).max(128)

const RESULT_TTL_MS = 10 * 60 * 1000

/**
 * Base of the queue job progress namespaces (`/csv-import`,
 * `/row-file-batch`, `/table-file-import`). Each one repeated byte by byte the
 * `join` handler (ownership -> plan -> room -> outcome replay) and
 * `storeResult`; what changes is the name, the queue the payload comes from, the
 * `protect` shielding and the log prefix.
 */
export abstract class JobRoomNamespaceBase<
  TCompleted extends Record<string, unknown>,
> extends SocketNamespaceBase {
  protected abstract readonly namespaceName: string
  protected abstract readonly logTag: string
  /**
   * `protect` options; `/csv-import` requires `requirePrivileged`. A method, not
   * a field: `di:check` reads an `undefined` instance field as a broken
   * injection.
   */
  protected protectOptions(): SocketAuthOptions | undefined {
    return undefined
  }

  constructor(
    protected readonly auth: SocketAuthContract,
    protected readonly jobResults: JobResultContract,
  ) {
    super()
  }

  /** Job payload from the queue, or `null` if it does not exist (anymore). */
  protected abstract findPayload(jobId: string): Promise<JobRoomPayload | null>

  protected create(io: SocketIOServer, decode: JwtDecoder): Namespace {
    const namespace = io.of(this.namespaceName)

    this.auth.protect(namespace, decode, this.protectOptions())

    namespace.on('connection', (socket) => {
      socket.on('join', async (data: unknown): Promise<void> => {
        // The `jobId` arrives from the client, as arbitrary JSON: the event validator
        // only lets the id through (`backend-fastify.md` §9). Without checking
        // ownership, any authenticated user would follow someone else's job,
        // including the per-row errors, which carry data of the refused
        // rows.
        const joined = JobRoomJoinValidator.safeParse(data)
        if (!joined.success) return
        const jobId = joined.data
        const payload = await this.findPayload(jobId)
        if (!payload) return

        const userId = this.auth.userIdOf(socket)
        const workspace: unknown = socket.handshake.auth?.workspace
        let requested = ''
        if (typeof workspace === 'string') requested = workspace

        // Three proofs, all required: the job exists, the requester is the owner, and
        // the tab is on the same plan as the job (the installation is a legitimate plan).
        // Failing any of them does not join the room -- and does not answer, so as not to
        // confirm that the job exists.
        if (payload.actorUserId !== userId) return
        if (
          TenantScope.planeKey(payload.workspace?._id) !==
          TenantScope.planeKey(requested)
        )
          return

        // The room name comes from the **job**, not from the handshake: the client value
        // already served as a check above, and using it here would let the client
        // choose the room string.
        // `join` returns a promise when the adapter is asynchronous (Redis).
        await socket.join(TenantScope.jobRoom(payload.workspace?._id, jobId))

        const stored = await this.jobResults.read(this.namespaceName, jobId)
        if (!stored) return

        if (stored.kind === 'completed') {
          socket.emit(JOB_ROOM_EVENT.COMPLETED, stored.event)
          return
        }
        socket.emit(JOB_ROOM_EVENT.ERROR, stored.event)
      })
    })

    return namespace
  }

  storeResult(jobId: string, result: StoredFinalEvent<TCompleted>): void {
    void this.persistResult(jobId, result)
  }

  /**
   * In Redis, not in a process `Map`: with more than one replica, whoever
   * finished the job and whoever serves the reconnecting tab may be different
   * processes (`services/job-result/`). Failing here only loses the late
   * delivery; the live event already went out to the room.
   */
  private async persistResult(
    jobId: string,
    result: StoredFinalEvent<TCompleted>,
  ): Promise<void> {
    try {
      await this.jobResults.save(
        this.namespaceName,
        jobId,
        result,
        RESULT_TTL_MS,
      )
    } catch (error) {
      logger.warn(
        { err: error },
        `[${this.logTag}] falha ao guardar o resultado do job:`,
      )
    }
  }
}
