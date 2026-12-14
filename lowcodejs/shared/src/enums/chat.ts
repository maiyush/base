export const CHAT_EVENT = {
  STATUS: 'status',
  READY: 'ready',
  THINKING: 'thinking',
  TOOL_CALL: 'tool_call',
  TOOL_RESULT: 'tool_result',
  TOOL_ERROR: 'tool_error',
  MESSAGE: 'message',
  ERROR: 'error',
  HISTORY: 'history',
  LLM_INFO: 'llm_info',
  /** Server -> client: a write requested by the model, to be confirmed on screen. */
  TOOL_PROPOSAL: 'tool_proposal',
  /** Server -> client: the proposal closed (approved, refused or expired). */
  TOOL_PROPOSAL_CLOSED: 'tool_proposal_closed',
  /** Client -> server: the user's decision about a proposal. */
  TOOL_DECISION: 'tool_decision',
} as const

export type ChatEvent = (typeof CHAT_EVENT)[keyof typeof CHAT_EVENT]

export const CHAT_EVENTS: ReadonlyArray<ChatEvent> = Object.values(CHAT_EVENT)

/** What the user answers to a write proposal from the assistant. */
export const CHAT_TOOL_DECISION = {
  APPROVE: 'approve',
  REJECT: 'reject',
} as const

export type ChatToolDecision =
  (typeof CHAT_TOOL_DECISION)[keyof typeof CHAT_TOOL_DECISION]

export const CHAT_TOOL_DECISIONS: ReadonlyArray<ChatToolDecision> =
  Object.values(CHAT_TOOL_DECISION)

/** LLM provider of the AI assistant (configurable in /settings). */
export const AI_LLM_PROVIDER = {
  OPENAI: 'openai',
  GEMINI: 'gemini',
  CLAUDE: 'claude',
  OPENROUTER: 'openrouter',
  OLLAMA: 'ollama',
} as const

export type AiLlmProvider =
  (typeof AI_LLM_PROVIDER)[keyof typeof AI_LLM_PROVIDER]

export const AI_LLM_PROVIDERS: ReadonlyArray<AiLlmProvider> =
  Object.values(AI_LLM_PROVIDER)
