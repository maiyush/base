import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import LlmChatService from '#services/llm-chat/llm-chat.service'
import LlmConfigService from '#services/llm-config/llm-config.service'
import SettingService from '#services/setting/setting.service'

import type {
  LlmCompletion,
  LlmCompletionInput,
} from './llm-completion.contract'
import { LlmCompletionContract } from './llm-completion.contract'

@Service()
export default class LlmCompletionService extends LlmCompletionContract {
  constructor(
    private readonly setting: SettingService,
    private readonly llmConfig: LlmConfigService,
    private readonly llmChat: LlmChatService,
  ) {
    super()
  }

  async complete(input: LlmCompletionInput): Promise<LlmCompletion> {
    const setting = await this.setting.current()
    const config = this.llmConfig.resolve(setting)

    if (!setting.AI_ASSISTANT_ENABLED || !config.isConfigured) {
      return { kind: 'not-configured' }
    }

    try {
      const provider = this.llmChat.providerFor(config)
      const result = await provider.complete({
        messages: [
          { role: 'system', content: input.system },
          { role: 'user', content: input.user },
        ],
      })

      // A provider that answers without assistant text is a provider failure.
      const { message } = result
      if (message.role !== 'assistant' || typeof message.content !== 'string') {
        return { kind: 'failed' }
      }

      return { kind: 'text', text: message.content }
    } catch (error) {
      logger.error({ err: error }, '[chat > llm-completion][error]:')
      return { kind: 'failed' }
    }
  }
}
