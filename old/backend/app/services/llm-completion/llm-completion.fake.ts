import type {
  LlmCompletion,
  LlmCompletionInput,
} from './llm-completion.contract'
import { LlmCompletionContract } from './llm-completion.contract'

/**
 * The LLM without a provider, for unit specs (`domain.md` §10: mock only at
 * the external boundary): every question lands in `asked` and gets the
 * answer the spec set, by default a text one.
 */
export class LlmCompletionFake extends LlmCompletionContract {
  readonly asked: LlmCompletionInput[] = []

  constructor(
    private readonly answer: LlmCompletion = { kind: 'text', text: '' },
  ) {
    super()
  }

  /** A fake that answers `text`, the shape a tool asking for JSON reads. */
  static answering(text: string): LlmCompletionFake {
    return new LlmCompletionFake({ kind: 'text', text })
  }

  complete(input: LlmCompletionInput): Promise<LlmCompletion> {
    this.asked.push(input)
    return Promise.resolve(this.answer)
  }
}
