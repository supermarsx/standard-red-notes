import { useAssistantCopy, type AssistantCopy } from './useAssistantCopy'
import { describeResearchFailure, type ResearchRunFailure } from '@/Assistant/AssistantResearchError'
import { useCallback, useEffect, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Button from '@/Components/Button/Button'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { DeepResearchProgress, DeepResearchReport, DEFAULT_DEEP_RESEARCH_LIMITS } from '@/Assistant/deepResearch'
import { getDeepResearchAvailability, runDeepResearchForApplication } from '@/Assistant/deepResearchRunner'
import {
  AssistantSessionPrincipal,
  assistantSessionPrincipalMatches,
  captureAssistantSessionPrincipal,
} from '@/Assistant/assistantSessionPrincipal'

type Props = {
  application: WebApplication
  /** Close the panel and return to the chat. */
  onClose: () => void
  onTopicChange?: (topic: string) => void
}

const progressLabel = (progress: DeepResearchProgress, copy: AssistantCopy): string => {
  switch (progress.kind) {
    case 'researching-web':
      return copy('assistantResearchSourceProgress', {
        phase: copy(
          progress.phase === 'searching'
            ? 'assistantSearchingReading'
            : progress.phase === 'summarizing'
              ? 'assistantSummarizingEvidence'
              : 'assistantPlanningSearch',
        ),
        sources: progress.sourceCount,
        limit: progress.maxSources,
      })
    case 'searching-web':
      return copy('assistantSearchingApprovedWebSources')
    case 'searching':
      return copy('assistantSearchingYourNotes')
    case 'reading':
      return copy(progress.noteCount === 1 ? 'assistantReadingOneNote' : 'assistantReadingNotes', {
        count: progress.noteCount,
      })
    case 'refining':
      return copy('assistantResearchRefining', { round: progress.round })
    case 'synthesizing':
      return copy('assistantResearchSynthesizing')
  }
}

function DeepResearchPanelImpl({ application, onClose, onTopicChange }: Props) {
  const copy = useAssistantCopy()
  const { presentPane } = useResponsiveAppPane()

  const [question, setQuestion] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const [includeWeb, setIncludeWeb] = useState(true)
  const [progress, setProgress] = useState<DeepResearchProgress | null>(null)
  const [report, setReport] = useState<DeepResearchReport | null>(null)
  const [error, setError] = useState<ResearchRunFailure | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runPrincipalRef = useRef<AssistantSessionPrincipal | null>(null)
  const mountedRef = useRef(true)
  const [, setPreferenceRevision] = useState(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
      abortRef.current = null
      runPrincipalRef.current = null
    }
  }, [])

  useEffect(() => {
    return application.addEventObserver(async (event) => {
      if (!mountedRef.current) {
        return
      }
      if (
        event === ApplicationEvent.PreferencesChanged ||
        event === ApplicationEvent.SignedIn ||
        event === ApplicationEvent.SignedOut ||
        event === ApplicationEvent.KeyStatusChanged
      ) {
        if (
          event === ApplicationEvent.SignedIn ||
          event === ApplicationEvent.SignedOut ||
          event === ApplicationEvent.KeyStatusChanged
        ) {
          const runPrincipal = runPrincipalRef.current
          if (
            event === ApplicationEvent.KeyStatusChanged ||
            (runPrincipal &&
              !assistantSessionPrincipalMatches(runPrincipal, captureAssistantSessionPrincipal(application.sessions)))
          ) {
            abortRef.current?.abort()
          }
        }
        setPreferenceRevision((revision) => revision + 1)
      }
    })
  }, [application])

  const availability = getDeepResearchAvailability(application)
  const unavailableReason = availability.reason || copy('assistantDeepResearchUnavailable')

  const run = useCallback(async () => {
    const trimmed = question.trim()
    if (!trimmed || isRunning || abortRef.current) {
      return
    }
    setError(null)
    setReport(null)
    setIsRunning(true)
    const controller = new AbortController()
    abortRef.current = controller
    runPrincipalRef.current = captureAssistantSessionPrincipal(application.sessions)
    try {
      const result = await runDeepResearchForApplication(application, trimmed, {
        signal: controller.signal,
        includeWeb,
        onProgress: (phase) => {
          if (mountedRef.current && !controller.signal.aborted) {
            setProgress(phase)
          }
        },
      })
      if (!mountedRef.current || controller.signal.aborted) {
        return
      }
      if (result === null) {
        setError({ kind: 'unavailable' })
      } else {
        setReport(result)
      }
    } catch (caught) {
      if (mountedRef.current && !controller.signal.aborted) {
        setError({ kind: 'failed', cause: caught })
      }
    } finally {
      if (mountedRef.current) {
        setIsRunning(false)
        setProgress(null)
        if (abortRef.current === controller) {
          abortRef.current = null
          runPrincipalRef.current = null
        }
      }
    }
  }, [application, question, isRunning, includeWeb])

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const openNote = useCallback(
    (uuid: string) => {
      void application.itemListController.openNote(uuid)
      presentPane(AppPaneId.Editor)
    },
    [application, presentPane],
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Icon type="search" className="text-info" />
          {copy('assistantDeepResearch')}
        </div>
        <button
          className="hover:bg-contrast rounded p-1"
          onClick={onClose}
          aria-label={copy('assistantBackToChat')}
          title={copy('assistantBackToChat')}
          data-localize-tooltip=""
        >
          <Icon type="close" size="small" />
        </button>
      </div>

      <div className="flex-grow overflow-y-auto px-4 py-3">
        <div className="border-warning bg-warning-faded text-warning rounded border border-solid p-3 text-sm">
          {copy('assistantDeepResearchPrivacy', {
            rounds: DEFAULT_DEEP_RESEARCH_LIMITS.maxRounds,
            notes: DEFAULT_DEEP_RESEARCH_LIMITS.maxNotes,
          })}
        </div>

        {!availability.available && (
          <div className="border-border bg-contrast text-neutral mt-3 rounded border p-3 text-sm">
            {unavailableReason}
          </div>
        )}

        <label className="text-passive-1 mt-3 block text-xs font-semibold tracking-wide uppercase">
          {copy('assistantResearchQuestion')}
        </label>
        <textarea
          className="border-border bg-default focus:border-info mt-1 w-full resize-none rounded border px-3 py-2 text-sm focus:outline-none"
          rows={3}
          placeholder={copy('assistantResearchQuestionExample')}
          value={question}
          disabled={isRunning || !availability.available}
          onChange={(event) => {
            setQuestion(event.target.value)
            onTopicChange?.(event.target.value)
          }}
        />

        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={includeWeb}
            disabled={isRunning}
            onChange={(event) => setIncludeWeb(event.target.checked)}
          />
          {copy('assistantIncludeApprovedWebSources')}
        </label>
        <div className="mt-2 flex items-center gap-2">
          {isRunning ? (
            <Button label={copy('assistantStop')} onClick={stop} />
          ) : (
            <Button
              primary
              label={copy('assistantRunDeepResearch')}
              onClick={() => void run()}
              disabled={!question.trim() || !availability.available}
            />
          )}
          {progress && <span className="text-passive-0 text-xs">{progressLabel(progress, copy)}</span>}
        </div>

        {error && (
          <div className="border-danger bg-default text-danger mt-3 rounded border px-3 py-2 text-sm" role="alert">
            {error.kind === 'unavailable' ? unavailableReason : describeResearchFailure(error.cause, copy)}
          </div>
        )}

        {report && (
          <div className="mt-4">
            {report.report && (
              <div className="bg-contrast text-text rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">
                {report.report}
              </div>
            )}

            {report.sources.length > 0 && (
              <div className="mt-3">
                <div className="text-passive-1 mb-1 text-xs font-semibold tracking-wide uppercase">
                  {copy('assistantCitedSourceCount', { count: report.sources.length })}
                </div>
                <ol className="flex flex-col gap-1">
                  {report.sources.map((source, index) => (
                    <li key={source.uuid} className="flex items-start gap-2 text-sm">
                      <span className="text-passive-1 mt-0.5 flex-shrink-0">[{index + 1}]</span>
                      <button
                        className="text-info text-left hover:underline"
                        onClick={() => openNote(source.uuid)}
                        title={copy('assistantOpenThisNote')}
                        data-localize-tooltip=""
                      >
                        {source.title || copy('assistantUntitledNote')}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {report.webEvidence?.sources.length ? (
              <div className="mt-3">
                <div className="text-passive-1 mb-1 text-xs font-semibold">{copy('assistantRetrievedWebSources')}</div>
                <ul className="flex flex-col gap-1 text-sm">
                  {report.webEvidence.sources.map((source, index) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-info hover:underline"
                      >
                        [W{index + 1}] {source.title || source.url}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div
              className={classNames(
                'text-passive-1 mt-3 text-xs',
                report.stopReason === 'no-candidates' && 'text-warning',
              )}
            >
              {report.rounds > 0 &&
                copy(report.rounds === 1 ? 'assistantResearchOneRound' : 'assistantResearchRounds', {
                  count: report.rounds,
                }) + ' '}
              {copy(report.sources.length === 1 ? 'assistantResearchReadOneNote' : 'assistantResearchReadNotes', {
                count: report.sources.length,
                reason: stopReasonLabel(report, copy),
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const stopReasonLabel = (report: DeepResearchReport, copy: AssistantCopy): string => {
  if (report.webResearch?.stopReason === 'time-limit') {
    return copy('assistantResearchReportTimeLimit')
  }
  switch (report.stopReason) {
    case 'model-finished':
      return copy('assistantResearchEnough')
    case 'max-rounds':
      return copy('assistantResearchRoundCap')
    case 'no-new-notes':
      return copy('assistantResearchNoMoreNotes')
    case 'no-candidates':
      return copy('assistantResearchNoMatchingNotes')
    case 'aborted':
      return copy('assistantResearchStopped')
  }
}

const DeepResearchPanel = observer(DeepResearchPanelImpl)

export default DeepResearchPanel
