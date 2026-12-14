import type { LlmChatProvider } from '#services/llm-completion/llm-completion.contract'

export type ClaudeConfig = {
  readonly apiKey: string
  readonly model: string
}

/** Adapter of the Anthropic messages API to the chat contract. */
export abstract class ClaudeProviderContract {
  abstract create(config: ClaudeConfig): LlmChatProvider
}
