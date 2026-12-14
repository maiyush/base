import { Service } from 'fastify-decorators'

import { DocTranscriptionConfigRepository } from '#extensions/core/tools/doc-transcription/repositories/doc-transcription-config/doc-transcription-config.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

import type {
  DocTranscriptionConfig,
  DocTranscriptionConfigView,
} from './doc-transcription.types'

/**
 * Document transcriber config: one row per **plane** (the installation and
 * each environment), with the `_id` derived from it.
 */
@Service()
export default class DocTranscriptionConfigService {
  constructor(
    private readonly docTranscriptionConfigs: DocTranscriptionConfigRepository,
    private readonly crypto: SecretCryptoContract,
  ) {}

  /**
   * The credential's AAD. It names the field, and only it: it is what prevents a
   * ciphertext moved from elsewhere (the Setting LLM key, a vault
   * secret) from opening here.
   *
   * The environment does **not** go in, for the same reason as `SettingService`: migration
   * 48 copied the installation config to the default environment without going through
   * here, and with the environment in the AAD the copied value would arrive unreadable on the
   * other side.
   */
  private static readonly API_KEY_CONTEXT = 'doc-transcription:apiKey'

  /** Decrypts the credential of the read config. */
  private opened(config: DocTranscriptionConfig): DocTranscriptionConfig {
    return {
      ...config,
      apiKey: this.crypto.decrypt(
        config.apiKey,
        DocTranscriptionConfigService.API_KEY_CONTEXT,
      ),
    }
  }

  /** Creates the empty config on first access; never returns `null`. */
  async getOrCreate(): Promise<DocTranscriptionConfig> {
    // One config per plane: the repository derives the `_id` from it.
    const existing = await this.docTranscriptionConfigs.findCurrent()
    if (existing) return this.opened(existing)

    return this.docTranscriptionConfigs.createCurrent()
  }

  /**
   * Stores the config with the credential **encrypted**.
   *
   * The `apiKey` is the credential of an external API and was in plain text in
   * Mongo. The `toConfigView` projection already removed it from the response, but that covers the
   * API and does not cover the database: a dump, backup or read replica delivered the
   * credential in clear text. Same decision (and same service) as decision #9, which did
   * that with the six `Setting` secrets.
   *
   * The returned entity comes back open: the caller expects the usable value, and
   * `transcribe` sends it in the `X-Api-Key` header.
   */
  async save(
    data: Partial<DocTranscriptionConfig>,
  ): Promise<DocTranscriptionConfig> {
    const sealed: Partial<DocTranscriptionConfig> = { ...data }
    if (data.apiKey !== undefined) {
      sealed.apiKey = this.crypto.encrypt(
        data.apiKey,
        DocTranscriptionConfigService.API_KEY_CONTEXT,
      )
    }

    const saved = await this.docTranscriptionConfigs.saveCurrent(sealed)
    return this.opened(saved)
  }

  /**
   * Removes the credential from the config before it becomes an HTTP response. The `apiKey` is
   * write-only: no route returns it, not even to whoever just stored it; the screen
   * only needs `apiKeyConfigured` to tell "not configured" from
   * "hidden".
   */
  view(config: DocTranscriptionConfig): DocTranscriptionConfigView {
    return {
      apiUrl: config.apiUrl,
      model: config.model,
      documentTypes: config.documentTypes,
      apiKeyConfigured: Boolean(config.apiKey),
    }
  }
}
