import Spinner from '@/Components/Spinner/Spinner'
import { observer } from 'mobx-react-lite'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { ItemListController } from '@/Controllers/ItemList/ItemListController'
import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'
import { getContextualSearchAvailability, runContextualRerank } from '@/Assistant/contextualSearch'
import { isContextualSearchEnabled } from '@/Assistant/contextualSearchSettings'
import Icon from '../Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

type Props = {
  application: WebApplication
  itemListController: ItemListController
}

/**
 * "Search with AI" action for the search bar. Only rendered when the web-local AI
 * contextual-search toggle is ON (default OFF). It re-ranks the TOP-N algorithmic
 * candidates by semantic relevance using the configured assistant provider — a
 * single, submit-triggered model call (never fired on keystroke). Degrades to a
 * disabled button with an explanatory tooltip when no provider is configured.
 */
const AiContextualSearch = ({ application, itemListController }: Props) => {
  const { t } = useTranslation('search')
  const [error, setError] = useState<AssistantCompletionError | 'failed' | 'unavailable' | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  // Off by default — when disabled the whole action is absent and search is the
  // unchanged algorithmic behavior.
  const enabled = isContextualSearchEnabled()

  const availability = getContextualSearchAvailability(application)

  const query = itemListController.aiRerankQuery
  const hasQuery = query.trim().length > 0
  const isActive = itemListController.aiContextualOrder !== null && itemListController.aiContextualQuery === query

  const runAiSearch = useCallback(async () => {
    setError(null)
    const currentQuery = itemListController.aiRerankQuery
    if (currentQuery.trim().length === 0) {
      return
    }

    // Cancel any previous in-flight re-rank so rapid clicks don't pile up.
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller

    const candidates = itemListController.getAiRerankCandidates()
    itemListController.setAiContextualLoading(true)
    try {
      const orderedUuids = await runContextualRerank(application, currentQuery, candidates, {
        signal: controller.signal,
      })
      if (controller.signal.aborted) {
        return
      }
      if (orderedUuids) {
        itemListController.setAiContextualOrder(currentQuery, orderedUuids)
      } else {
        setError('unavailable')
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof AssistantCompletionError ? caught : 'failed')
      }
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null
      }
      itemListController.setAiContextualLoading(false)
    }
  }, [application, itemListController])

  if (!enabled) {
    return null
  }

  const disabled = !availability.available || !hasQuery || itemListController.aiContextualLoading
  const tooltip = !availability.available
    ? availability.reason || t('aiUnavailableTooltip')
    : !hasQuery
      ? t('aiTypeQueryFirst')
      : t('aiTooltip')
  const errorDetail = error instanceof AssistantCompletionError ? error.describe() : undefined

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <StyledTooltip label={tooltip} showOnHover>
          <button
            role="button"
            aria-label={t('aiSearchWithAi')}
            aria-pressed={isActive}
            aria-busy={itemListController.aiContextualLoading || undefined}
            disabled={disabled}
            className={
              'flex items-center gap-1 rounded-full border px-2 py-1 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ' +
              (isActive ? 'border-info bg-info text-info-contrast' : 'border-border text-neutral hover:bg-contrast')
            }
            onClick={() => void runAiSearch()}
          >
            {itemListController.aiContextualLoading ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <Icon type="dashboard" size="small" />
            )}
            <span>{itemListController.aiContextualLoading ? t('aiRanking') : t('aiSearchWithAi')}</span>
          </button>
        </StyledTooltip>
        {isActive && <span className="text-passive-1 text-xs">{t('aiRankedByRelevance')}</span>}
      </div>
      {availability.available && hasQuery && <span className="text-passive-1 text-xs">{t('aiPrivacyNotice')}</span>}
      {error && (
        <span className="text-danger text-xs" role="alert">
          {t(error === 'unavailable' ? 'aiUnavailable' : 'aiRankFailed')}
          {errorDetail && (
            <>
              {' '}
              <bdi>{errorDetail}</bdi>
            </>
          )}
        </span>
      )}
    </div>
  )
}

export default observer(AiContextualSearch)
