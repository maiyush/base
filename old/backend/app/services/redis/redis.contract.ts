import type Redis from 'ioredis'
import type { RedisOptions } from 'ioredis'

/**
 * Redis connections. Before, the module opened a connection at import time; it was enough
 * for someone to touch the file for the process to start holding a socket, including
 * in tests and in standalone scripts. Now the shared connection is lazy.
 */
export abstract class RedisContract {
  /** Shared connection, opened on the first call. */
  abstract connection(): Redis

  /** Dedicated connection for BullMQ (requires `maxRetriesPerRequest: null`). */
  abstract createQueueConnection(extra?: RedisOptions): Redis

  /**
   * The `prefix` of every BullMQ `Queue` and `Worker`: project and environment
   * (`lowcodejs:<env>:bull`). BullMQ does not accept ioredis' `keyPrefix`, so the
   * namespace of the queues goes through its own option (`backend.md` §5.7 item 15).
   */
  abstract queuePrefix(): string

  /** Closes the shared connection, if it was opened. Called on shutdown. */
  abstract close(): Promise<void>
}
