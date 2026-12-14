import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'

import DocTranscriptionConfigService from '#extensions/core/tools/doc-transcription/doc-transcription-config.service'
import type { DocTranscriptionConfigMemoryRepository } from '#extensions/core/tools/doc-transcription/repositories/doc-transcription-config/doc-transcription-config.memory.repository'
import { DocTranscriptionConfigRepository } from '#extensions/core/tools/doc-transcription/repositories/doc-transcription-config/doc-transcription-config.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import { provide } from '#tests/di-fixtures'
import { settingCrypto } from '#tests/setting-fixtures'

/**
 * The config service of the transcriber over the memory repository, with the
 * real crypto: what the config use-cases inject, for their unit specs.
 */
export function docTranscriptionConfigs(
  configs: DocTranscriptionConfigMemoryRepository,
): ServiceMock {
  const service = configureServiceTest({
    service: DocTranscriptionConfigService,
    mocks: [
      provide(DocTranscriptionConfigRepository, configs),
      provide(SecretCryptoContract, settingCrypto()),
    ],
  })
  return provide(DocTranscriptionConfigService, service)
}
