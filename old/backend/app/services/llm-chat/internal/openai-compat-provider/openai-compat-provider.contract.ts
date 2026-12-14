import type { LlmChatProvider } from '#services/llm-completion/llm-completion.contract'

export type OpenAiCompatConfig = {
  readonly baseUrl: string
  readonly apiKey: string
  readonly model: string
  readonly extraHeaders?: Record<string, string>
}

/**
 * Adapter of any API compatible with OpenAI `/chat/completions`:
 * covers OpenAI, OpenRouter, Gemini (OpenAI endpoint) and Ollama.
 */
export abstract class OpenAiCompatProviderContract {
  abstract create(config: OpenAiCompatConfig): LlmChatProvider
}
