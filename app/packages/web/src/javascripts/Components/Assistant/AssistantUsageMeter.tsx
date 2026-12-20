import { FunctionComponent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { classNames } from '@standardrednotes/utils'
import { buildMeterModel, formatResetDuration, TokenWindowUsage } from '@/Assistant/usageMeter'
import type { ChatTokenUsage } from '@/Assistant/usageMeterProvider'
import { formatTokens } from '@/Components/Footer/assistantUsageFormat'

const FIVE_HOUR_WINDOW_HOURS = 5

type WindowMeterProps = {
  label: string
  shortLabel: string
  window: TokenWindowUsage | undefined
}

/** Inline window status; full counts and reset details remain available on hover and to assistive technology. */
const WindowMeter: FunctionComponent<WindowMeterProps> = ({ label, shortLabel, window }) => {
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const model = useMemo(() => buildMeterModel(window, locale), [window, locale])
  const resetIn =
    window && !model.unavailable && !model.unlimited ? formatResetDuration(window.resetsAt, Date.now(), locale) : ''
  const reset = resetIn && resetIn !== 'now' ? t('assistantMeterResetIn', { duration: resetIn }) : ''

  const value = model.unavailable
    ? t('assistantMeterUnavailable')
    : model.unlimited
      ? t('assistantMeterUnlimitedValue', { used: model.usedLabel })
      : model.valueLabel
  const detail = model.unavailable
    ? t('assistantMeterUnavailableDetail', { label })
    : model.unlimited
      ? t('assistantMeterUnlimitedDetail', { label, used: model.usedLabel })
      : t('assistantMeterLimitedDetail', { label, value, percent: model.percentLabel })
  const accessibleDetail = reset ? `${detail} · ${reset}` : detail
  return (
    <span
      className="inline-flex items-baseline gap-1 whitespace-nowrap"
      role="progressbar"
      aria-label={t('assistantMeterWindowLabel', { label })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={model.unlimited || model.unavailable ? undefined : model.percent}
      aria-valuetext={accessibleDetail}
      title={accessibleDetail}
    >
      <span className="text-passive-1">{shortLabel}</span>
      <span className={classNames('font-medium tabular-nums', model.textColorClass)}>{value}</span>
      {reset && <span className="text-passive-1">· {resetIn}</span>}
    </span>
  )
}

type Props = {
  fiveHour: TokenWindowUsage | undefined
  weekly: TokenWindowUsage | undefined
  chat?: ChatTokenUsage
  className?: string
}

/**
 * In-chat usage details with a single compact line for account limits.
 */
const AssistantUsageMeter: FunctionComponent<Props> = ({ fiveHour, weekly, chat, className }) => {
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [expanded, setExpanded] = useState(false)
  if (!fiveHour && !weekly && !chat) {
    return null
  }
  const count = (value: number | undefined) => {
    return value === undefined ? t('assistantMeterNotReported') : formatTokens(value, locale)
  }
  const input = chat?.last?.input
  const limit = chat?.last?.contextLimit
  const percent = input !== undefined && limit ? Math.round((input / limit) * 100) : undefined
  const percentLabel =
    percent === undefined ? '' : new Intl.NumberFormat(locale, { style: 'percent' }).format(percent / 100)
  const fiveHourLabel = new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'narrow' }).format(
    FIVE_HOUR_WINDOW_HOURS,
  )
  const weeklyLabel = t('assistantWeeklyWindow')
  const contextValue = limit
    ? t('assistantMeterContext', {
        input: count(input),
        limit: count(limit),
        percent: percentLabel ? ` (${percentLabel})` : '',
      })
    : t('assistantMeterContextUnknown', { input: count(input) })

  return (
    <div className={classNames('flex min-w-0 flex-col gap-2', className)}>
      <div
        className="flex flex-wrap items-center gap-2 text-[11px] leading-4"
        role="group"
        aria-label={t('assistantTokenLimits')}
      >
        {fiveHour && (
          <WindowMeter
            label={t('assistantFiveHourWindow', { hours: FIVE_HOUR_WINDOW_HOURS })}
            shortLabel={fiveHourLabel}
            window={fiveHour}
          />
        )}
        {fiveHour && weekly && (
          <span className="text-passive-2" aria-hidden="true">
            ·
          </span>
        )}
        {weekly && <WindowMeter label={weeklyLabel} shortLabel={weeklyLabel} window={weekly} />}
        <button
          type="button"
          className="text-passive-1 hover:text-passive-0 rounded px-1 py-0.5"
          aria-expanded={expanded}
          aria-label={t('assistantUsageDetails')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '▴' : '▾'} {t('assistantUsage')}
        </button>
      </div>
      {expanded && chat && (
        <div
          className="text-passive-1 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums"
          role="group"
          aria-label={t('assistantChatTokenUsage')}
        >
          <span title={t('assistantLastCallUsageHelp')}>
            {t('assistantMeterLastCall', { input: count(chat.last?.input), output: count(chat.last?.output) })}
          </span>
          <span title={t('assistantChatUsageHelp')}>
            {t('assistantMeterChat', { input: count(chat.input), output: count(chat.output) })}
            {chat.calls > 0 &&
              ` · ${t('assistantMeterReportedCalls', { reported: chat.reportedCalls, total: chat.calls })}`}
          </span>
          <span title={t('assistantInputContextHelp')}>{contextValue}</span>
          {percent !== undefined && (
            <div
              className="bg-passive-3 h-1 w-full overflow-hidden rounded-full"
              role="progressbar"
              aria-label={t('assistantLastCallContextUsage')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, percent)}
              aria-valuetext={contextValue}
            >
              <div
                className={classNames(
                  'h-full',
                  percent >= 100 ? 'bg-danger' : percent >= 80 ? 'bg-warning' : 'bg-info',
                )}
                style={{ width: `${Math.min(100, percent)}%` }}
              />
            </div>
          )}
        </div>
      )}
      {expanded && [fiveHour, weekly].some((window) => window && !window.unavailable && window.limitTokens > 0) && (
        <div className="text-passive-1 text-[11px]">
          {fiveHour && !fiveHour.unavailable && fiveHour.limitTokens > 0 && (
            <span>
              {t('assistantMeterRemaining', {
                label: fiveHourLabel,
                remaining: count(Math.max(0, fiveHour.limitTokens - fiveHour.usedTokens)),
              })}{' '}
            </span>
          )}
          {weekly && !weekly.unavailable && weekly.limitTokens > 0 && (
            <span>
              {t('assistantMeterRemaining', {
                label: weeklyLabel,
                remaining: count(Math.max(0, weekly.limitTokens - weekly.usedTokens)),
              })}
            </span>
          )}{' '}
          {t('assistantRollingUsage')}
        </div>
      )}
    </div>
  )
}

export default AssistantUsageMeter
