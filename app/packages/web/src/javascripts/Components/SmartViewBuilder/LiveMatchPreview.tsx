import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { useEffect, useState } from 'react'
import Icon from '../Icon/Icon'
import Spinner from '../Spinner/Spinner'
import { AddSmartViewModalController } from './AddSmartViewModalController'
import { evaluatePredicateMatches, MatchPreviewResult } from './PredicateMatchPreview'

type Props = {
  controller: AddSmartViewModalController
}

const DEBOUNCE_MS = 300

/**
 * Live, debounced "Matches N items right now" preview for the guided builder.
 *
 * It reads the builder's current predicate (observed, so it re-runs as the user
 * edits conditions), then evaluates it against the app's in-memory notes/files
 * off the render path (debounced) using the resilient pure evaluator. An
 * invalid/incomplete predicate shows a gentle hint instead of a count and never
 * throws.
 */
const LiveMatchPreview = ({ controller }: Props) => {
  // Reading toJson() here (inside an observer) tracks the builder's operator +
  // predicates, so this component re-renders whenever the user edits a rule.
  const { t, i18n } = useTranslation('notes')
  const predicateJson = controller.predicateController.toJson()
  const serialized = JSON.stringify(predicateJson)

  const [result, setResult] = useState<MatchPreviewResult | null>(null)
  const [isComputing, setIsComputing] = useState(false)

  useEffect(() => {
    setIsComputing(true)
    const handle = window.setTimeout(() => {
      try {
        const items = controller.getPreviewItems()
        setResult(evaluatePredicateMatches(JSON.parse(serialized), items, controller.getTagsForItem))
      } catch {
        setResult(null)
      }
      setIsComputing(false)
    }, DEBOUNCE_MS)

    return () => {
      window.clearTimeout(handle)
    }
  }, [serialized, controller])

  const isUsable = result != null && result.status === 'ok'

  return (
    <div className="border-border bg-contrast flex flex-col gap-2 rounded-md border px-4 py-3" aria-live="polite">
      <div className="flex items-center gap-2">
        <Icon type="search" size="small" className="text-info flex-shrink-0" />
        <div className="text-sm font-semibold">
          {!isUsable ? (
            <span className="text-passive-0">{t('smartViewPreview')}</span>
          ) : (
            <span>{t('smartViewMatchCount', { number: result.count.toLocaleString(i18n.language) })}</span>
          )}
        </div>
        {isComputing && <Spinner className="h-3.5 w-3.5" />}
      </div>

      {!isUsable && <div className="text-passive-1 text-xs">{t('smartViewPreviewHint')}</div>}

      {isUsable && result.sampleTitles.length > 0 && (
        <ul className="ml-1 flex flex-col gap-1">
          {result.sampleTitles.map((title, index) => (
            <li key={index} className="text-passive-0 flex items-center gap-1.5 text-sm">
              <Icon type="notes" size="small" className="text-passive-1 flex-shrink-0" />
              <span className="truncate">{title ?? t('sharing:untitled')}</span>
            </li>
          ))}
          {result.count > result.sampleTitles.length && (
            <li className="text-passive-1 ml-6 text-xs">
              {t('smartViewOthers', {
                number: (result.count - result.sampleTitles.length).toLocaleString(i18n.language),
              })}
            </li>
          )}
        </ul>
      )}

      {isUsable && result.count === 0 && <div className="text-passive-1 text-xs">{t('smartViewNoMatches')}</div>}

      {isUsable && result.limited && (
        <div className="text-passive-1 text-xs">
          {t('smartViewLimit', {
            scanned: result.scanned.toLocaleString(i18n.language),
            total: result.totalAvailable.toLocaleString(i18n.language),
          })}
        </div>
      )}
    </div>
  )
}

export default observer(LiveMatchPreview)
