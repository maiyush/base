import { AI_LLM_PROVIDER } from '@lowcodejs/shared'
import type {
  Setting,
  JsonObject,
  SettingPatch,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

export type AiLlmProvider = ValueOf<typeof AI_LLM_PROVIDER>

export type ResolvedLlmConfig = {
  readonly provider: AiLlmProvider
  readonly apiKey: string | null
  readonly model: string
  readonly baseUrl: string | null
  readonly isConfigured: boolean
}

const DEFAULT_MODEL_BY_PROVIDER = {
  [AI_LLM_PROVIDER.OPENAI]: 'gpt-4.1-nano',
  [AI_LLM_PROVIDER.GEMINI]: 'gemini-2.0-flash',
  [AI_LLM_PROVIDER.CLAUDE]: 'claude-3-5-haiku-20241022',
  [AI_LLM_PROVIDER.OPENROUTER]: 'openai/gpt-4o-mini',
  [AI_LLM_PROVIDER.OLLAMA]: 'llama3.2',
} as const satisfies Record<AiLlmProvider, string>

const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1'

const PROVIDER_LABELS = {
  [AI_LLM_PROVIDER.OPENAI]: 'OpenAI',
  [AI_LLM_PROVIDER.GEMINI]: 'Google Gemini',
  [AI_LLM_PROVIDER.CLAUDE]: 'Anthropic Claude',
  [AI_LLM_PROVIDER.OPENROUTER]: 'OpenRouter',
  [AI_LLM_PROVIDER.OLLAMA]: 'Ollama (local)',
} as const satisfies Record<AiLlmProvider, string>

/**
 * LLM configuration derived from the Setting document. Concentrates the per-provider
 * defaults and the reconciliation with the legacy `OPENAI_*` fields, which are still
 * written as a mirror so as not to break old installations.
 */
@Service()
export default class LlmConfigService {
  /** A valid provider from a free value; falls back to OPENAI. */
  parseProvider(value: string | null | undefined): AiLlmProvider {
    const normalized = (value ?? '').trim().toLowerCase()
    const match = Object.values(AI_LLM_PROVIDER).find((v) => v === normalized)
    if (match) return match
    return AI_LLM_PROVIDER.OPENAI
  }

  /** Provider display label. */
  providerLabel(provider: AiLlmProvider): string {
    return PROVIDER_LABELS[provider]
  }

  /** Modelo default do provedor. */
  defaultModel(provider: AiLlmProvider): string {
    return DEFAULT_MODEL_BY_PROVIDER[provider]
  }

  /** Base URL default do Ollama. */
  defaultOllamaBaseUrl(): string {
    return DEFAULT_OLLAMA_BASE_URL
  }

  /** Effective config, already with defaults and the legacy fields fallback. */
  resolve(setting: Partial<Setting> | null | undefined): ResolvedLlmConfig {
    const provider = this.parseProvider(setting?.AI_LLM_PROVIDER)
    const apiKey =
      setting?.LLM_API_KEY?.trim() || setting?.OPENAI_API_KEY?.trim() || null
    const model =
      setting?.LLM_MODEL?.trim() ||
      setting?.OPENAI_MODEL?.trim() ||
      this.defaultModel(provider)
    const baseUrl = setting?.LLM_BASE_URL?.trim() || this.defaultOllamaBaseUrl()

    // The if/else covers both cases; the initial value was always discarded.
    let isConfigured = Boolean(apiKey?.trim() && model?.trim())
    if (provider === AI_LLM_PROVIDER.OLLAMA) {
      isConfigured = Boolean(baseUrl?.trim() && model?.trim())
    }

    let resolvedBaseUrl = setting?.LLM_BASE_URL?.trim() || null
    if (provider === AI_LLM_PROVIDER.OLLAMA) resolvedBaseUrl = baseUrl

    return {
      provider,
      apiKey,
      model,
      baseUrl: resolvedBaseUrl,
      isConfigured,
    }
  }

  /** AI fields ready for the API response. */
  projectFields(setting: Partial<Setting>): JsonObject {
    const resolved = this.resolve(setting)
    return {
      AI_LLM_PROVIDER: resolved.provider,
      LLM_API_KEY: resolved.apiKey,
      LLM_MODEL: resolved.model,
      LLM_BASE_URL: resolved.baseUrl,
      OPENAI_API_KEY: resolved.apiKey,
      OPENAI_MODEL: resolved.model,
    }
  }

  /** Normalizes the update payload, mirroring LLM_* and OPENAI_*. */
  prepareForSave(payload: SettingPatch): SettingPatch {
    const provider = this.parseProvider(payload.AI_LLM_PROVIDER)

    let llmKey: string | undefined
    if (payload.LLM_API_KEY !== undefined && payload.LLM_API_KEY !== null) {
      llmKey = payload.LLM_API_KEY.trim() || undefined
    }
    let openAiKey: string | undefined
    if (
      payload.OPENAI_API_KEY !== undefined &&
      payload.OPENAI_API_KEY !== null
    ) {
      openAiKey = payload.OPENAI_API_KEY.trim() || undefined
    }

    if (llmKey !== undefined) {
      payload.LLM_API_KEY = llmKey
      if (provider === AI_LLM_PROVIDER.OPENAI) {
        payload.OPENAI_API_KEY = llmKey
      }
    } else if (openAiKey !== undefined) {
      payload.OPENAI_API_KEY = openAiKey
      payload.LLM_API_KEY = openAiKey
    } else {
      delete payload.LLM_API_KEY
      delete payload.OPENAI_API_KEY
    }

    if (payload.LLM_MODEL !== undefined) {
      if (provider === AI_LLM_PROVIDER.OPENAI) {
        payload.OPENAI_MODEL = payload.LLM_MODEL
      }
    } else if (payload.OPENAI_MODEL !== undefined) {
      payload.LLM_MODEL = payload.OPENAI_MODEL
    }

    if (payload.AI_LLM_PROVIDER !== undefined) {
      payload.AI_LLM_PROVIDER = provider
    }

    return payload
  }
}
