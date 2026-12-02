import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { ConflictResolutionStrategyValue } from '@standardnotes/snjs'
import { ToastType, addToast } from '@standardnotes/toast'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import RevisionDiffView from '@/Components/RevisionHistoryModal/RevisionDiffView'
import { getDiffableTextFromContent } from '@/Components/RevisionHistoryModal/RevisionDiff'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'

import { ComparableConflictPair, ConflictPair, isComparableConflictPair, useConflicts } from './useConflicts'
import { autoMergeText, buildManualMergeStartingText } from './mergeText'
import { runAiConflictMerge } from './conflictMerge'
import { ConflictAiSettings, loadConflictAiSettings, saveConflictAiSettings } from './conflictAiSettings'

type Props = {
  application: WebApplication
}

const STRATEGY_OPTIONS: ConflictResolutionStrategyValue[] = ['ask', 'keepBoth', 'keepLocal', 'keepRemote']

/**
 * Splits a diffable text blob (title on the first line, body after) back into a
 * title/text pair so a manual/auto merge can be written onto a note. Mirrors how
 * getDiffableTextFromContent composes the two.
 */
const splitMergedText = (merged: string): { title: string; text: string } => {
  const normalized = merged.replace(/\r\n/g, '\n')
  const newlineIndex = normalized.indexOf('\n')
  if (newlineIndex === -1) {
    return { title: normalized, text: '' }
  }
  return {
    title: normalized.slice(0, newlineIndex),
    text: normalized.slice(newlineIndex + 1),
  }
}

/**
 * A conflicted copy whose original is gone. There is no second version to diff
 * against, so the whole compare-and-choose UI would be misleading here. Present the
 * copy on its own terms instead: it is a recovered note, and the only decision left
 * is whether to keep it.
 */
const RecoveredCopyRow: FunctionComponent<{
  pair: ConflictPair
  controller: ReturnType<typeof useConflicts>
}> = ({ pair, controller }) => {
  const { t } = useTranslation('settings')
  const [busy, setBusy] = useState(false)

  const run = useCallback(
    async (action: () => Promise<void>, successMessage: string) => {
      setBusy(true)
      try {
        await action()
        addToast({ type: ToastType.Success, message: successMessage })
      } catch (error) {
        console.error(error)
        addToast({ type: ToastType.Error, message: t('conflictResolveFailed') })
      } finally {
        setBusy(false)
      }
    },
    [t],
  )

  return (
    <div className="border-border mt-4 rounded border border-solid p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Subtitle>{pair.conflictedCopy.title || t('conflictUntitledNote')}</Subtitle>
        <span className="bg-info text-info-contrast rounded px-1.5 py-0.5 text-xs font-bold">
          {t('conflictRecovered')}
        </span>
      </div>

      <Text className="mb-3">{t('conflictRecoveredDescription')}</Text>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          primary
          disabled={busy}
          label={t('conflictKeepRecovered')}
          onClick={() => void run(() => controller.keepBoth(pair), t('conflictKeptRecovered'))}
        />
        <Button
          disabled={busy}
          label={t('conflictDeleteRecovered')}
          onClick={() => void run(() => controller.keepRemote(pair), t('conflictDeletedRecovered'))}
        />
      </div>
    </div>
  )
}

const ConflictRow: FunctionComponent<{
  pair: ComparableConflictPair
  controller: ReturnType<typeof useConflicts>
  application: WebApplication
  aiSettings: ConflictAiSettings
  aiAvailability: { available: boolean; reason?: string }
}> = ({ pair, controller, application, aiSettings, aiAvailability }) => {
  const { t } = useTranslation('settings')
  const [busy, setBusy] = useState(false)
  const [aiMerging, setAiMerging] = useState(false)
  const [mergeText, setMergeText] = useState<string | null>(null)
  // True when the text currently in the merge editor came from the AI (drives the
  // "review the AI's proposal" callout above the editor).
  const [mergeFromAi, setMergeFromAi] = useState(false)

  const localText = useMemo(() => getDiffableTextFromContent(pair.conflictedCopy.content), [pair])
  const remoteText = useMemo(() => getDiffableTextFromContent(pair.original.content), [pair])

  // The AI merge action is only offered when the user has opted in AND the assistant
  // is configured. We surface the reason when it is unavailable.
  const aiMergeEnabled = aiSettings.enabled && aiAvailability.available

  const run = useCallback(
    async (action: () => Promise<void>, successMessage: string) => {
      setBusy(true)
      try {
        await action()
        addToast({ type: ToastType.Success, message: successMessage })
      } catch (error) {
        console.error(error)
        addToast({ type: ToastType.Error, message: t('conflictResolveFailed') })
      } finally {
        setBusy(false)
      }
    },
    [t],
  )

  const openManualMerge = useCallback(() => {
    setMergeFromAi(false)
    setMergeText(buildManualMergeStartingText(localText, remoteText))
  }, [localText, remoteText])

  const openAutoMerge = useCallback(() => {
    const result = autoMergeText(localText, remoteText)
    if (result.clean) {
      // No overlapping hunks: save the merge directly.
      const { title, text } = splitMergedText(result.text)
      void run(() => controller.saveMerged(pair, title, text), t('conflictAutoMerged'))
    } else {
      // Overlaps remain: drop the user into the manual editor with markers.
      setMergeFromAi(false)
      setMergeText(result.text)
      addToast({
        type: ToastType.Regular,
        message: t('conflictOverlapping'),
      })
    }
  }, [localText, remoteText, controller, pair, run, t])

  // AI merge: send BOTH versions to the configured provider and load the proposed
  // merge into the editor for REVIEW. Even with fully-automatic apply opted in, we
  // surface the result first when the user manually triggers this action. Falls back
  // to a manual merge (with a toast) when the model returns junk or errors.
  const openAiMerge = useCallback(async () => {
    if (!aiMergeEnabled) {
      return
    }
    setAiMerging(true)
    try {
      const merged = await runAiConflictMerge(application, { localText, remoteText })
      if (merged === null) {
        addToast({
          type: ToastType.Error,
          message: t('conflictAiUnusable'),
        })
        setMergeFromAi(false)
        setMergeText(buildManualMergeStartingText(localText, remoteText))
        return
      }
      setMergeFromAi(true)
      setMergeText(merged)
      addToast({
        type: ToastType.Regular,
        message: t('conflictAiProposed'),
      })
    } catch (error) {
      console.error(error)
      addToast({
        type: ToastType.Error,
        message: t('conflictAiFailed'),
      })
      setMergeFromAi(false)
      setMergeText(buildManualMergeStartingText(localText, remoteText))
    } finally {
      setAiMerging(false)
    }
  }, [aiMergeEnabled, application, localText, remoteText, t])

  const saveManualMerge = useCallback(() => {
    if (mergeText === null) {
      return
    }
    const { title, text } = splitMergedText(mergeText)
    void run(() => controller.saveMerged(pair, title, text), t('conflictMergedSaved')).then(() => {
      setMergeText(null)
      setMergeFromAi(false)
    })
  }, [mergeText, controller, pair, run, t])

  return (
    <div className="border-border mt-4 rounded border border-solid p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Subtitle>{pair.original.title || t('conflictUntitledNote')}</Subtitle>
        <span className="bg-danger text-danger-contrast rounded px-1.5 py-0.5 text-xs font-bold">
          {t('conflictBadge')}
        </span>
      </div>

      <div className="border-border h-64 overflow-hidden rounded border">
        <RevisionDiffView
          oldContent={pair.original.content}
          newContent={pair.conflictedCopy.content}
          oldLabel={t('conflictOtherDiffLabel')}
          newLabel={t('conflictLocalDiffLabel')}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          disabled={busy}
          label={t('conflictStrategy_keepLocal')}
          onClick={() => void run(() => controller.keepLocal(pair), t('conflictKeptLocal'))}
        />
        <Button
          disabled={busy}
          label={t('conflictStrategy_keepRemote')}
          onClick={() => void run(() => controller.keepRemote(pair), t('conflictKeptRemote'))}
        />
        <Button
          disabled={busy}
          label={t('conflictKeepBoth')}
          onClick={() => void run(() => controller.keepBoth(pair), t('conflictKeptBoth'))}
        />
        <Button disabled={busy || aiMerging} label={t('conflictManualMerge')} onClick={openManualMerge} />
        <Button disabled={busy || aiMerging} label={t('conflictAutoMerge')} onClick={openAutoMerge} />
        {aiSettings.enabled && (
          <Button
            disabled={busy || aiMerging || !aiMergeEnabled}
            label={aiMerging ? t('conflictAiMerging') : t('conflictAiMerge')}
            onClick={() => void openAiMerge()}
            title={aiMergeEnabled ? t('conflictAiMergeTooltip') : aiAvailability.reason}
          />
        )}
      </div>

      {aiSettings.enabled && !aiAvailability.available && (
        <Text className="text-passive-0 mt-2 text-xs">{aiAvailability.reason}</Text>
      )}

      {mergeText !== null && (
        <div className="mt-3">
          {mergeFromAi && (
            <div className="border-warning bg-warning-faded mb-2 rounded border border-solid p-3 text-sm">
              <div className="text-warning font-semibold">{t('conflictAiReview')}</div>
              <p className="mt-1">{t('conflictAiReviewDescription')}</p>
            </div>
          )}
          <Text className="mb-1">
            <Trans
              t={t}
              i18nKey="conflictEditMerge"
              components={{
                marker1: <code>{'<<<<<<<'}</code>,
                marker2: <code>=======</code>,
                marker3: <code>{'>>>>>>>'}</code>,
              }}
            />
          </Text>
          <textarea
            className="border-border bg-default text-text block h-48 w-full rounded border border-solid px-2 py-1.5 font-mono text-sm"
            value={mergeText}
            onChange={(event) => setMergeText(event.target.value)}
            disabled={busy}
          />
          <div className="mt-2 flex gap-2">
            <Button primary disabled={busy} label={t('conflictSaveMerged')} onClick={saveManualMerge} />
            <Button disabled={busy} label={t('conflictCancel')} onClick={() => setMergeText(null)} />
          </div>
        </div>
      )}
    </div>
  )
}

const Conflicts: FunctionComponent<Props> = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const controller = useConflicts(application)

  const aiAvailability = useMemo(() => getSelectionAIAvailability(application), [application])
  const [aiSettings, setAiSettings] = useState<ConflictAiSettings>(() => loadConflictAiSettings())

  // Keep the persisted copy in sync if some other surface changed it while this
  // pane was open.
  useEffect(() => {
    setAiSettings(loadConflictAiSettings())
  }, [])

  const updateAiSettings = useCallback((next: ConflictAiSettings) => {
    setAiSettings(next)
    saveConflictAiSettings(next)
  }, [])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('conflictTitle')}</Title>
        <Text>{t('conflictIntroduction')}</Text>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('conflictDefaultStrategyTitle')}</Subtitle>
        <Text className="mb-2">
          {t('conflictDefaultStrategyDescription')}
          {controller.serverDefaultStrategy && (
            <> {t('conflictServerDefault', { strategy: t(`conflictStrategy_${controller.serverDefaultStrategy}`) })}</>
          )}
        </Text>

        <label className="block">
          <span className="text-sm font-medium lg:text-xs">{t('conflictStrategyLabel')}</span>
          <select
            className="border-border bg-default text-text mt-1 block w-full rounded border border-solid px-2 py-1.5 text-base lg:text-sm"
            value={controller.clientStrategy}
            onChange={(event) => controller.setStrategy(event.target.value as ConflictResolutionStrategyValue)}
          >
            {STRATEGY_OPTIONS.map((strategy) => (
              <option key={strategy} value={strategy}>
                {t(`conflictStrategy_${strategy}`)}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-3 flex items-center justify-between">
          <div className="me-4 flex flex-col">
            <Subtitle>{t('conflictAutoResolve')}</Subtitle>
            <Text>{t('conflictAutoResolveDescription')}</Text>
          </div>
          <Switch
            checked={controller.autoResolveEnabled}
            onChange={(checked) => controller.setAutoResolveEnabled(checked)}
          />
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('conflictAiAssistance')}</Subtitle>
        <Text className="mb-2">{t('conflictAiAssistanceDescription')}</Text>

        {/* Privacy / security note — same border-warning callout pattern as the
              Assistant pane, Suggest tags, and Narrate. */}
        <div className="border-warning bg-warning-faded mb-3 rounded border border-solid p-3 text-sm">
          <div className="text-warning font-semibold">{t('conflictAiPrivacy')}</div>
          <p className="mt-1">{t('conflictAiPrivacyDescription')}</p>
        </div>

        <div className="flex items-center justify-between">
          <div className="me-4 flex flex-col">
            <Subtitle>{t('conflictAiEnable')}</Subtitle>
            <Text>{t('conflictAiEnableDescription')}</Text>
          </div>
          <Switch
            checked={aiSettings.enabled}
            onChange={(checked) =>
              // Turning AI off also clears the fully-automatic apply opt-in.
              updateAiSettings({ enabled: checked, autoApply: checked ? aiSettings.autoApply : false })
            }
          />
        </div>

        {aiSettings.enabled && !aiAvailability.available && (
          <Text className="text-passive-0 mt-2 text-xs">{aiAvailability.reason}</Text>
        )}

        <div className="mt-3 flex items-center justify-between">
          <div className="me-4 flex flex-col">
            <Subtitle>{t('conflictAiAutoApply')}</Subtitle>
            <Text>{t('conflictAiAutoApplyDescription')}</Text>
          </div>
          <Switch
            disabled={!aiSettings.enabled}
            checked={aiSettings.autoApply}
            onChange={(checked) => updateAiSettings({ ...aiSettings, autoApply: checked })}
          />
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>
          {controller.count > 0 ? t('conflictCurrentWithCount', { count: controller.count }) : t('conflictCurrent')}
        </Subtitle>
        {controller.count === 0 ? (
          <Text className="mt-2">{t('conflictNone')}</Text>
        ) : (
          controller.pairs.map((pair) => {
            // A copy whose original is gone has no second version to compare against,
            // so it gets the recovered-note treatment instead of the diff UI.
            if (!isComparableConflictPair(pair)) {
              return <RecoveredCopyRow key={pair.id} pair={pair} controller={controller} />
            }

            return (
              <ConflictRow
                key={pair.id}
                pair={pair}
                controller={controller}
                application={application}
                aiSettings={aiSettings}
                aiAvailability={aiAvailability}
              />
            )
          })
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Conflicts)
