import { AI_LLM_PROVIDER } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

export type AiLlmProvider =
  (typeof AI_LLM_PROVIDER)[keyof typeof AI_LLM_PROVIDER]

const AI_LLM_PROVIDERS: ReadonlyArray<string> = Object.values(AI_LLM_PROVIDER)

// The value arrives as a free string (form state, Select, API); the guard is what
// narrows it to the enum, without an assertion.
export function isAiLlmProvider(value: unknown): value is AiLlmProvider {
  return typeof value === 'string' && AI_LLM_PROVIDERS.includes(value)
}

// An empty or unknown provider falls back to OpenAI, the Setting default.
export function toAiLlmProvider(value: unknown): AiLlmProvider {
  if (isAiLlmProvider(value)) return value
  return AI_LLM_PROVIDER.OPENAI
}

export const AI_LLM_PROVIDER_OPTIONS: Array<{
  value: AiLlmProvider
  label: string
  description: string
}> = [
  {
    value: AI_LLM_PROVIDER.OPENAI,
    label: 'OpenAI',
    get description(): string {
      return m.settings_ai_provider_openai_description()
    },
  },
  {
    value: AI_LLM_PROVIDER.GEMINI,
    label: 'Google Gemini',
    get description(): string {
      return m.settings_ai_provider_gemini_description()
    },
  },
  {
    value: AI_LLM_PROVIDER.CLAUDE,
    label: 'Anthropic Claude',
    get description(): string {
      return m.settings_ai_provider_claude_description()
    },
  },
  {
    value: AI_LLM_PROVIDER.OPENROUTER,
    label: 'OpenRouter',
    get description(): string {
      return m.settings_ai_provider_openrouter_description()
    },
  },
  {
    value: AI_LLM_PROVIDER.OLLAMA,
    label: 'Ollama (local)',
    get description(): string {
      return m.settings_ai_provider_ollama_description()
    },
  },
]

// The chat assistant models. Document transcription has its own
// OpenAI list (vision, with price), and does not reuse this one: see `OPENAI_MODELS`
// in `extensions/core/tools/doc-transcription/-config-tab.tsx`.
export const LLM_MODEL_OPTIONS: Record<
  AiLlmProvider,
  Array<{ value: string; label: string }>
> = {
  [AI_LLM_PROVIDER.OPENAI]: [
    { value: 'gpt-4.1-nano', label: 'GPT-4.1 Nano' },
    { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
    { value: 'gpt-4.1', label: 'GPT-4.1' },
    { value: 'gpt-5-nano', label: 'GPT-5 Nano' },
    { value: 'gpt-5-mini', label: 'GPT-5 Mini' },
    { value: 'gpt-5', label: 'GPT-5' },
    { value: 'gpt-5.2', label: 'GPT-5.2' },
    { value: 'gpt-5.4', label: 'GPT-5.4' },
    { value: 'gpt-5.4-nano', label: 'GPT-5.4 Nano' },
    { value: 'gpt-5.4-mini', label: 'GPT-5.4 Mini' },
    { value: 'gpt-5.5', label: 'GPT-5.5' },
    { value: 'gpt-5.5-pro', label: 'GPT-5.5 Pro' },
  ],
  [AI_LLM_PROVIDER.GEMINI]: [
    { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { value: 'gemini-2.0-flash-lite', label: 'Gemini 2.0 Flash Lite' },
    { value: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
    { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
  ],
  [AI_LLM_PROVIDER.CLAUDE]: [
    { value: 'claude-3-5-haiku-20241022', label: 'Claude 3.5 Haiku' },
    { value: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet' },
    { value: 'claude-3-opus-20240229', label: 'Claude 3 Opus' },
  ],
  [AI_LLM_PROVIDER.OPENROUTER]: [
    { value: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o Mini' },
    { value: 'openai/gpt-4o', label: 'OpenAI GPT-4o' },
    {
      value: 'anthropic/claude-3.5-haiku',
      label: 'Anthropic Claude 3.5 Haiku',
    },
    { value: 'google/gemini-2.0-flash-001', label: 'Google Gemini 2.0 Flash' },
    { value: 'meta-llama/llama-3.3-70b-instruct', label: 'Meta Llama 3.3 70B' },
  ],
  [AI_LLM_PROVIDER.OLLAMA]: [
    { value: 'llama3.2', label: 'Llama 3.2' },
    { value: 'llama3.1', label: 'Llama 3.1' },
    { value: 'mistral', label: 'Mistral' },
    { value: 'qwen2.5', label: 'Qwen 2.5' },
    { value: 'gemma2', label: 'Gemma 2' },
  ],
}

export function getLlmProviderLabel(provider: string): string {
  const found = AI_LLM_PROVIDER_OPTIONS.find((o) => o.value === provider)
  return found?.label ?? provider
}

export function providerRequiresApiKey(provider: AiLlmProvider): boolean {
  return provider !== AI_LLM_PROVIDER.OLLAMA
}

export function providerShowsBaseUrl(provider: AiLlmProvider): boolean {
  return provider === AI_LLM_PROVIDER.OLLAMA
}
