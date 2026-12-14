import { describe, expect, it } from 'vitest'

import {
  AI_LLM_PROVIDER_OPTIONS,
  LLM_MODEL_OPTIONS,
  getLlmProviderLabel,
  isAiLlmProvider,
  providerRequiresApiKey,
  providerShowsBaseUrl,
  toAiLlmProvider,
} from './ai-llm-providers'
import { AI_LLM_PROVIDER } from './entity'

describe('AI LLM providers', () => {
  it('narrows only the known provider values', () => {
    expect(isAiLlmProvider(AI_LLM_PROVIDER.GEMINI)).toBe(true)
    expect(isAiLlmProvider('unknown')).toBe(false)
    expect(isAiLlmProvider(null)).toBe(false)
  })

  it('falls back to OpenAI for an empty or unknown provider', () => {
    expect(toAiLlmProvider(AI_LLM_PROVIDER.OLLAMA)).toBe(AI_LLM_PROVIDER.OLLAMA)
    expect(toAiLlmProvider('')).toBe(AI_LLM_PROVIDER.OPENAI)
    expect(toAiLlmProvider(undefined)).toBe(AI_LLM_PROVIDER.OPENAI)
  })

  it('labels a known provider and echoes an unknown one', () => {
    expect(getLlmProviderLabel(AI_LLM_PROVIDER.CLAUDE)).toBe('Anthropic Claude')
    expect(getLlmProviderLabel('custom')).toBe('custom')
  })

  it('asks the local Ollama for a base URL instead of an API key', () => {
    expect(providerRequiresApiKey(AI_LLM_PROVIDER.OLLAMA)).toBe(false)
    expect(providerShowsBaseUrl(AI_LLM_PROVIDER.OLLAMA)).toBe(true)
    expect(providerRequiresApiKey(AI_LLM_PROVIDER.OPENAI)).toBe(true)
    expect(providerShowsBaseUrl(AI_LLM_PROVIDER.OPENAI)).toBe(false)
  })

  it('offers at least one model for every selectable provider', () => {
    for (const option of AI_LLM_PROVIDER_OPTIONS) {
      expect(LLM_MODEL_OPTIONS[option.value].length).toBeGreaterThan(0)
    }
  })
})
