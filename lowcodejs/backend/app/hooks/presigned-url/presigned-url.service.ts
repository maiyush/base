import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import {
  StorageContract,
  type StoragePresignedDownloadInput,
} from '#services/storage/storage.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import TypeGuardService from '#services/type-guard/type-guard.service'

import { PresignedUrlHookContract } from './presigned-url.contract'

/** The same validity as `GET /files/:_id/download`. */
const DOWNLOAD_URL_TTL_SECONDS = 60 * 60

/**
 * Ceiling of nodes visited in the sweep. A listing of records with nested
 * groups is large, but finite; the ceiling exists so that an
 * unexpected payload does not turn serialization into an endless sweep.
 */
const MAX_VISITED_NODES = 100_000

/** The route that already returns the signed URL; see `handle`. */
const DOWNLOAD_ROUTE = '/files/:_id/download'

/** What makes a string worth looking at closely. */
const STORAGE_PATH = '/storage/'

/**
 * A storage URL embedded in text -- the `<img src>` the rich text editor
 * stores inside the field HTML.
 *
 * The host is **not** checked against `APP_SERVER_URL` on purpose: the HTML
 * stored before an installation migration carries the old address, and
 * requiring the current one would leave precisely those out of the fix. What bounds the
 * reach is the shape of the key (hex hash or static name, plus extension, in one
 * or two segments) added to the requirement of a Storage document existing.
 *
 * The old query enters the match and is discarded: the expired signature that
 * lives in it is exactly what is being replaced.
 *
 * The `)` stays **out** of the query because it delimits the image in markdown --
 * `![alt](url?expires=...&signature=...)`. Without that exclusion the match
 * swallowed the closing parenthesis and the replacement broke the link. A storage
 * signature is hex or base64url, so it never carries real parentheses.
 */
const EMBEDDED_STORAGE_URL =
  /https?:\/\/[^\s"'<>/]+\/storage\/([A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)?)(?:\?[^\s"'<>)]*)?/g

/** The storage keys embedded in a response text, and their rewrite to presigned URLs. */
export class StorageUrlRewrite {
  /**
   * The storage keys cited in a text, without repeating.
   *
   * Traversal is refused here: the read route also refuses, but only after
   * a valid signature pointing to the path exists, and not issuing the
   * signature is cheaper than depending on the second guard.
   */
  static readonly extractStorageKeys = (value: string): string[] => {
    const keys = new Set<string>()

    for (const match of value.matchAll(EMBEDDED_STORAGE_URL)) {
      const key = match[1]
      if (!key) continue
      if (key.includes('..')) continue
      keys.add(key)
    }

    return [...keys]
  }

  /** Swaps each URL of a known key for the freshly signed one; the rest of the text stays. */
  static readonly rewriteEmbeddedStorageUrls = (
    value: string,
    signed: ReadonlyMap<string, string>,
  ): string => {
    return value.replace(
      EMBEDDED_STORAGE_URL,
      (original: string, key: string) => signed.get(key) ?? original,
    )
  }
}

type StorageNode = {
  _id: string
  filename: string
  mimetype: string
  originalName: string
  url?: string
  location?: unknown
}

/** A string of the payload that cites storage, and how to return it rewritten. */
type StringSlot = {
  value: string
  write: (next: string) => void
}

@Service()
export default class PresignedUrlHookService implements PresignedUrlHookContract {
  constructor(
    private readonly storage: StorageContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly typeGuard: TypeGuardService,
  ) {}

  async handle(
    request: FastifyRequest,
    _response: FastifyReply,
    payload: unknown,
  ): Promise<unknown> {
    // The response of this route is already the signed URL now, with the disposition the
    // client asked for (`?download=`). Its `url` cites `/storage/` and fell into the
    // text rewrite, which re-signed without `download` and swapped the attachment
    // for the inline read.
    if (request.routeOptions?.url === DOWNLOAD_ROUTE) return payload

    const { nodes, slots } = this.collect(payload)
    if (nodes.length === 0 && slots.length === 0) return payload

    try {
      // A single batch: resolving the destination costs one read of the environment's
      // Setting, and signing one by one would do dozens of them per response. The embedded
      // text enters the same batch for the same reason.
      const known = await this.nodeInputs(nodes)
      const inputs: StoragePresignedDownloadInput[] = [...known.inputs]

      const embedded = await this.embeddedInputs(slots)
      inputs.push(...embedded.inputs)

      const urls = await this.storage.generatePresignedDownloadUrls(inputs)

      known.nodes.forEach((node, index) => {
        const url = urls[index]
        if (url) node.url = url
      })

      const signed = new Map<string, string>()
      embedded.filenames.forEach((filename, index) => {
        const url = urls[known.nodes.length + index]
        if (url) signed.set(filename, url)
      })

      if (signed.size > 0) {
        for (const slot of slots) {
          slot.write(
            StorageUrlRewrite.rewriteEmbeddedStorageUrls(slot.value, signed),
          )
        }
      }
    } catch (error) {
      // Failing here would bring down the whole response because of one attachment. The
      // `url` the model already builds keeps serving through the server itself.
      logger.error(
        { err: error },
        '[Storage] Falha ao assinar URLs da resposta:',
      )
    }

    return payload
  }

  /**
   * The nodes that are real Storage documents, with the metadata from the database.
   *
   * The shape alone is not enough: the user stores free objects (for example in
   * a field's `validations[].config`) and a `{ _id, filename, mimetype,
   * originalName, location }` built by hand with the key of a file of another
   * environment, or already in the trash, got a new signed URL on each read
   *. The node is only signed when the key has a document outside the
   * trash **with the same `_id`**, and `location`, `mimetype` and `originalName`
   * come from that document. The current plane is not required here, unlike
   * the text: a document loaded by the server legitimately crosses planes
   * (each environment's logo on the installation list).
   */
  private async nodeInputs(nodes: ReadonlyArray<StorageNode>): Promise<{
    nodes: StorageNode[]
    inputs: StoragePresignedDownloadInput[]
  }> {
    const known: StorageNode[] = []
    const inputs: StoragePresignedDownloadInput[] = []

    for (const node of nodes) {
      const meta = await this.metaCache.resolve(node.filename)
      if (!meta || meta._id !== node._id) continue

      known.push(node)
      inputs.push({
        filename: node.filename,
        mimetype: meta.mimetype,
        originalName: meta.originalName,
        expiresIn: DOWNLOAD_URL_TTL_SECONDS,
        location: meta.location,
      })
    }

    return { nodes: known, inputs }
  }

  private belongsToPlane(key: string, prefix: string): boolean {
    if (!key.startsWith(prefix)) return false
    return !key.slice(prefix.length).includes('/')
  }

  /**
   * The files cited inside text, with the metadata the disposition uses.
   *
   * The `mimetype` is not decoration: without it the disposition falls into the `attachment` that
   * became the default, and the rich text image would download instead of rendering.
   */
  private async embeddedInputs(slots: ReadonlyArray<StringSlot>): Promise<{
    filenames: string[]
    inputs: StoragePresignedDownloadInput[]
  }> {
    const candidates = new Set<string>()

    for (const slot of slots) {
      for (const key of StorageUrlRewrite.extractStorageKeys(slot.value))
        candidates.add(key)
    }

    const filenames: string[] = []
    const inputs: StoragePresignedDownloadInput[] = []

    const prefix = TenantScope.currentStoragePrefix()

    for (const filename of candidates) {
      // Only signs a key of the current plane. The metadata cache resolves across
      // all environments (decision #5), and the rich text is written by the user:
      // whoever had once known a key of another environment pasted it here and got
      // a new signed URL, from another plane, forever. The key is
      // `<prefix><name>.<ext>` -- prefix `slug/`, empty in the default environment.
      if (!this.belongsToPlane(filename, prefix)) continue

      // Without a Storage document there is nothing to sign. Leaving the URL as it is
      // is better than issuing a valid signature for a key the route does not
      // find: the 404 tells the truth, the 403 would lie.
      const meta = await this.metaCache.resolve(filename)
      if (!meta) continue

      filenames.push(filename)
      inputs.push({
        filename,
        mimetype: meta.mimetype,
        originalName: meta.originalName,
        expiresIn: DOWNLOAD_URL_TTL_SECONDS,
        location: meta.location,
      })
    }

    return { filenames, inputs }
  }

  /**
   * Every payload object that has the shape of a file, and every string that
   * cites storage. The shape is the criterion, and not the route, because the same document
   * shows up embedded in a record, in a group field, in a configuration and in a
   * forum message -- and the same holds for rich text, which lives in several
   * field types, in a custom page and in a table description.
   */
  private collect(payload: unknown): {
    nodes: StorageNode[]
    slots: StringSlot[]
  } {
    const nodes: StorageNode[] = []
    const slots: StringSlot[] = []
    const stack: unknown[] = [payload]
    const seen = new Set<object>()
    let visited = 0

    while (stack.length > 0) {
      const current = stack.pop()
      visited += 1
      if (visited > MAX_VISITED_NODES) break

      if (Array.isArray(current)) {
        if (seen.has(current)) continue
        seen.add(current)

        for (let index = 0; index < current.length; index += 1) {
          const item: unknown = current[index]
          if (typeof item !== 'string') {
            stack.push(item)
            continue
          }
          if (!item.includes(STORAGE_PATH)) continue
          slots.push({
            value: item,
            write: (next) => {
              current[index] = next
            },
          })
        }
        continue
      }

      if (!this.typeGuard.isPlainObject(current)) continue

      // A cycle does not happen in a payload that is going to become JSON, but `seen`
      // also avoids re-signing the same object referenced twice.
      if (seen.has(current)) continue
      seen.add(current)

      // The write reference is pinned **before** the type predicate: narrowing
      // `current` to `StorageNode` removes its index signature, and the
      // per-key rewrite stops compiling.
      const record: Record<string, unknown> = current

      const isStorageNode = this.isStorage(current)
      if (isStorageNode) nodes.push(current)

      for (const [key, value] of Object.entries(record)) {
        if (typeof value !== 'string') {
          stack.push(value)
          continue
        }
        // The document's own `url` is re-signed as a **node**. Collecting both
        // would make the text rewrite run over the node's, and with the
        // old value the string still carried.
        if (isStorageNode && key === 'url') continue
        if (!value.includes(STORAGE_PATH)) continue
        slots.push({
          value,
          write: (next) => {
            record[key] = next
          },
        })
      }
    }

    return { nodes, slots }
  }

  /**
   * The `_id` enters the criterion because what is signed here is the **document**. Without
   * it, the response of `GET /files/:_id/download` — which repeats `filename`,
   * `mimetype` and `originalName` beside the URL — had the shape of a file and
   * was re-signed, swapping the download URL for the inline read one and
   * silently dropping `Content-Disposition: attachment`.
   */
  private isStorage(value: Record<string, unknown>): value is StorageNode {
    return (
      typeof value._id === 'string' &&
      typeof value.filename === 'string' &&
      typeof value.mimetype === 'string' &&
      typeof value.originalName === 'string'
    )
  }
}
