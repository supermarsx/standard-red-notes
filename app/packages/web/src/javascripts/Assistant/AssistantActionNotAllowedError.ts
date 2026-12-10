import { getAssistantCopy, type AssistantCopy } from './assistantCopy'

/** An explicit permission/policy refusal, distinct from a retryable tool failure. */
export class AssistantActionNotAllowedError extends Error {
  readonly code = 'ASSISTANT_ACTION_NOT_ALLOWED'
  constructor(
    message: string,
    readonly describe?: () => string | undefined,
  ) {
    super(message)
    this.name = 'AssistantActionNotAllowedError'
  }

  static fromCopy(
    key: Parameters<AssistantCopy>[0],
    values?: Parameters<AssistantCopy>[1],
  ): AssistantActionNotAllowedError {
    const describe = () => getAssistantCopy(key, values)
    return new AssistantActionNotAllowedError(describe(), describe)
  }
}

export function isAssistantActionNotAllowedError(error: unknown): error is AssistantActionNotAllowedError {
  return error instanceof AssistantActionNotAllowedError
}

/**
 * Model-facing tool results for a refusal by the user. They stay in English
 * because the model reads them; the run's final notice is localized from them.
 */
export const USER_DECLINED_TOOL_MESSAGE = 'User declined the action.'
export const USER_DISMISSED_QUESTION_MESSAGE = 'The user dismissed the question. Do not assume an answer.'
export const MODE_TOOL_DENIAL = {
  chat: 'This tool is not available in chat mode.',
  plan: 'This tool is not available in plan mode.',
} as const
