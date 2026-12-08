/** An explicit permission/policy refusal, distinct from a retryable tool failure. */
export class AssistantActionNotAllowedError extends Error {
  readonly code = 'ASSISTANT_ACTION_NOT_ALLOWED'
  constructor(message: string) {
    super(message)
    this.name = 'AssistantActionNotAllowedError'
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
