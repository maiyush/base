import { Service } from 'fastify-decorators'

import { ImportConnectionRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.repository'
import type { ImportConnectionSummary } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

import type {
  ImportConnectionView,
  SourceCapabilities,
  SourceDescriptor,
} from './ir.types'

export type ConnectionSavePayload = {
  name: string
  url: string
  systemDatabase: string
  dataDatabase: string | null
  capabilities: SourceCapabilities
  owner: string
}

/**
 * The AAD of the encrypted `url`. The URL carries the source's user:password,
 * and a dump or backup of the system database does not carry the key.
 */
const URL_CONTEXT = 'import-connection:url'

/**
 * Persistence of the source connections.
 *
 * It exists as a service, and not as direct model access spread through the
 * use-cases, because of a rule that holds for every read of these
 * documents and cannot depend on someone remembering: the URL is `hidden`
 * and can **never** come out in an HTTP response. That is why `resolve()` (the
 * only one that loads it) returns a different type from `list()`.
 *
 * The documents are global: they do not carry the `ScopedCollection` scope (see
 * `import-connection.model.ts`), so none of these reads depends on a
 * scope plane. The cut is the owner: every read receives `ownerId`, and the
 * connection of another user answers as non-existent — the tool's capability
 * does not give access to the source credential someone else registered.
 */
@Service()
export default class MongoConnectionStoreService {
  constructor(
    private readonly importConnections: ImportConnectionRepository,
    private readonly secretCrypto: SecretCryptoContract,
  ) {}

  private toIso(value: Date | null | undefined): string | null {
    if (!value) return null
    return value.toISOString()
  }

  /** Public projection: note that `url` does not appear anywhere. */
  private toView(document: ImportConnectionSummary): ImportConnectionView {
    let capabilities: SourceCapabilities | null = null
    if (document.capabilities) capabilities = document.capabilities

    return {
      _id: String(document._id),
      name: document.name,
      systemDatabase: document.systemDatabase,
      dataDatabase: document.dataDatabase ?? null,
      capabilities,
      lastTestedAt: this.toIso(document.lastTestedAt),
      createdAt: this.toIso(document.createdAt) ?? '',
      updatedAt: this.toIso(document.updatedAt) ?? '',
    }
  }

  /**
   * Reconnecting the same source must not pile up a duplicate record: the natural
   * key is (url, system database), so the second time updates the first.
   */
  async save(payload: ConnectionSavePayload): Promise<ImportConnectionView> {
    // The stored `url` is randomized ciphertext (or legacy clear text), so the
    // natural key is matched after decrypting the owner's few connections.
    const candidates = await this.importConnections.listOwnedForDatabase(
      payload.owner,
      payload.systemDatabase,
    )
    const existing = candidates.find(
      (candidate) =>
        this.secretCrypto.decrypt(candidate.url, URL_CONTEXT) === payload.url,
    )
    const url = this.secretCrypto.encrypt(payload.url, URL_CONTEXT)

    if (existing) {
      const updated = await this.importConnections.refresh(
        String(existing._id),
        {
          // Re-sealed on every save: a legacy clear-text row stops being one.
          url,
          name: payload.name,
          dataDatabase: payload.dataDatabase,
          capabilities: payload.capabilities,
          lastTestedAt: new Date(),
        },
      )
      if (!updated) throw new Error('Conexao sumiu durante a atualizacao')
      return this.toView(updated)
    }

    const created = await this.importConnections.create({
      ...payload,
      url,
      lastTestedAt: new Date(),
    })

    return this.toView(created)
  }

  async list(ownerId: string): Promise<ImportConnectionView[]> {
    const documents = await this.importConnections.listOwned(ownerId)
    return documents.map((document) => this.toView(document))
  }

  /** Public view, without the URL. `null` when it does not exist or is in the trash. */
  async view(
    id: string,
    ownerId: string,
  ): Promise<ImportConnectionView | null> {
    const document = await this.importConnections.findOwned(id, ownerId)
    if (!document) return null
    return this.toView(document)
  }

  /**
   * Full descriptor, **with the credential**. Only for whoever is actually going to open the
   * connection; never serialize the return of this.
   */
  async resolve(id: string, ownerId: string): Promise<SourceDescriptor | null> {
    // `url` is `hidden`: only this path reads it, to open the connection.
    const document = await this.importConnections.findOwnedWithUrl(id, ownerId)

    if (!document) return null
    if (!document.capabilities) return null

    // Legacy clear text (before the encryption) comes back as it is.
    const url = this.secretCrypto.decrypt(document.url, URL_CONTEXT)
    if (!url) return null

    return {
      url,
      systemDatabase: document.systemDatabase,
      dataDatabase: document.dataDatabase ?? null,
      capabilities: document.capabilities,
    }
  }
}
