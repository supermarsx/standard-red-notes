import type { WebApplication } from '@/Application/WebApplication'
import { assistantInternetAccessEnabled } from './assistantInternetAccess'
import copy from '@/Internationalization/Resources/en/assistantVoiceSearchActions'

export const TELEGRAM_BRIDGE_ROUTE = '/v1/assistant/telegram'
export async function telegramBridgeRequest(
  application: WebApplication,
  action: 'inbox' | 'pair' | 'revoke' | 'reply' | 'ack',
  body: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  if (action !== 'revoke' && action !== 'ack' && !assistantInternetAccessEnabled(application)) {
    return { error: copy.assistantTelegramDisabled, issueKey: 'assistantTelegramDisabled', cancelled: true }
  }
  try {
    const result =
      action === 'inbox'
        ? await application.serverGetJsonRequest<Record<string, unknown>>(TELEGRAM_BRIDGE_ROUTE, signal)
        : await application.serverJsonRequest<Record<string, unknown>>(
            `${TELEGRAM_BRIDGE_ROUTE}/${action}`,
            body,
            signal,
          )
    if (!result.ok) {
      const code = (result.data?.error as { code?: string } | undefined)?.code
      const issues: Partial<Record<string, keyof typeof copy>> = {
        TELEGRAM_NOT_CONFIGURED: 'assistantTelegramConfigure',
        TELEGRAM_REPLY_UNCERTAIN: 'assistantTelegramUncertain',
        TELEGRAM_INBOX_FULL: 'assistantTelegramFull',
        INTERNET_ACCESS_DISABLED: 'assistantTelegramServerDisabled',
        TELEGRAM_MESSAGE_NOT_FOUND: 'assistantTelegramGone',
      }
      const issueKey = code && Object.hasOwn(issues, code) ? issues[code]! : 'assistantTelegramUnavailable'
      return {
        error: copy[issueKey],
        issueKey,
        ...(result.status === 401 || result.status === 403 ? { cancelled: true } : {}),
        ...(result.status === 429 ? { rateLimited: true } : {}),
      }
    }
    return result.data
  } catch {
    return {
      error: copy.assistantTelegramNetwork,
      issueKey: 'assistantTelegramNetwork',
    }
  }
}
