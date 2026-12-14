import type { JsonSchemaObject } from '#services/mcp-transport/mcp-transport.contract'

export type LlmCompletionInput = {
  /** The system instruction: role, response format, rules. */
  readonly system: string
  /** The content to process. */
  readonly user: string
}

/**
 * What the question gave: the text, the AI disabled or without a key, or the provider
 * failure. A fact, not an HTTP response: the use-case that asks writes the
 * `AI_NOT_CONFIGURED`/`LLM_REQUEST_FAILED`, where `openapi:generate` reads it.
 */
export type LlmCompletion =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'not-configured' }
  | { readonly kind: 'failed' }

/**
 * One question, one answer: the public LLM facade for whoever is not the chat.
 *
 * `internal/llm-chat` belongs to the socket — it orchestrates MCP tools and emits events. A
 * tool that only wants "read this and return JSON" needs none of that,
 * and cannot import `internal/`. This is the door.
 */
export abstract class LlmCompletionContract {
  abstract complete(input: LlmCompletionInput): Promise<LlmCompletion>
}

/** Internal format aligned with Chat Completions (OpenAI). */
export type LlmChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export type LlmToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type LlmChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | Array<LlmChatContentPart> }
  | {
      role: 'assistant'
      content: string | null
      tool_calls?: Array<LlmToolCall>
    }
  | { role: 'tool'; tool_call_id: string; content: string }

export type LlmChatTool = {
  type: 'function'
  function: {
    name: string
    description: string
    /** JSON Schema of the arguments, as MCP declares the tool. */
    parameters: JsonSchemaObject
  }
}

export type LlmChatCompletionResult = {
  message: LlmChatMessage
  finishReason: 'stop' | 'tool_calls' | 'error'
}

export type LlmChatProvider = {
  complete(params: {
    messages: Array<LlmChatMessage>
    tools?: Array<LlmChatTool>
  }): Promise<LlmChatCompletionResult>
}
