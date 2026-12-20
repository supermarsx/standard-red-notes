import type { WebApplication } from '@/Application/WebApplication'
import { classNames } from '@standardrednotes/snjs'
import { FunctionComponent, memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAssistantUsage } from '@/Hooks/useAssistantUsage'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { buildChipModel, capFraction, formatTokens, isAtLimit } from './assistantUsageFormat'

type Props = {
  application: WebApplication
}

const AssistantUsage: FunctionComponent<Props> = ({ application }) => {
  const { session, cap } = useAssistantUsage(application)
  const { t, i18n } = useTranslation('settings')
  const chip = buildChipModel(session.totalTokens, session.requests, cap)

  if (!chip.visible) {
    return null
  }

  const locale = i18n.resolvedLanguage
  const tokenCount = t('footerAssistantTokenCount', { tokens: formatTokens(session.totalTokens, locale) })
  const requestCap = chip.requestCap
  const primaryValue = requestCap
    ? t('footerAssistantRequestCount', { used: requestCap.used, limit: requestCap.limit })
    : tokenCount
  const label = t('footerAssistantUsageLabel', { value: primaryValue })
  const atLimit = isAtLimit(requestCap)

  const lines: string[] = []
  if (requestCap) {
    const percent = new Intl.NumberFormat(locale, { style: 'percent' }).format(capFraction(requestCap) ?? 0)
    lines.push(t('footerAssistantDailyRequests', { value: primaryValue, percent }))
    if (atLimit) {
      lines.push(t('footerAssistantDailyLimitReached'))
    }
  }
  lines.push(t('footerAssistantSessionRequests', { count: session.requests }))
  if (session.totalTokens > 0) {
    lines.push(
      t('footerAssistantSessionTokens', {
        total: session.totalTokens,
        prompt: session.promptTokens,
        completion: session.completionTokens,
      }),
    )
  }
  if (session.requests > 0 && session.requestsWithTokens < session.requests) {
    lines.push(t('footerAssistantMissingTokens', { count: session.requests - session.requestsWithTokens }))
  }
  lines.push(t('footerAssistantApproximate'))

  const colorClass = chip.warn ? (atLimit ? 'text-danger' : 'text-warning') : 'text-neutral'

  return (
    <StyledTooltip
      label={lines.join('\n')}
      className="whitespace-pre-line"
      type="description"
      side="top"
      localizeLabel={false}
    >
      <div
        className={classNames('flex items-center text-xs font-bold whitespace-nowrap select-none', colorClass)}
        role="status"
        aria-label={label}
        tabIndex={0}
      >
        <span>{label}</span>
        {requestCap && session.totalTokens > 0 && (
          <span className="ms-1 hidden font-normal opacity-70 lg:inline">· {tokenCount}</span>
        )}
      </div>
    </StyledTooltip>
  )
}

export default memo(AssistantUsage)
