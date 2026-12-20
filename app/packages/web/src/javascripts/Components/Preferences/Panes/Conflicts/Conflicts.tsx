import { loadConflictNote } from '@/Utils/Items/loadConflictNote'
import { isLiteNote } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { ConflictResolutionStrategyValue } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'
import type settings from '@/Internationalization/Resources/en/settings'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import RevisionDiffView from '@/Components/RevisionHistoryModal/RevisionDiffView'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'

import {
  canMergeConflict,
  canReviewConflictContent,
  ComparableConflictPair,
  ConflictPair,
  ConflictResolutionError,
  groupConflictPairs,
  isComparableConflictPair,
  isIdenticalConflict,
  useConflicts,
} from './useConflicts'
import { autoMergeText, buildManualMergeStartingText, getPhraseChoices, hasUnresolvedMergeMarkers } from './mergeText'
import { runAiConflictMerge } from './conflictMerge'
import { ConflictAiSettings, loadConflictAiSettings, saveConflictAiSettings } from './conflictAiSettings'
import { conflictVersionWithOrigin } from '@/Components/NoteView/NoteConflictResolutionModal/ConflictVersionLabels'
import {
  labelConflictVersions,
  readConflictCopyOrigin,
} from '@/Components/NoteView/NoteConflictResolutionModal/conflictVersionOrigin'

type Props = {
  application: WebApplication
  focusCopyUuid?: string
}

const STRATEGY_OPTIONS: ConflictResolutionStrategyValue[] = ['ask', 'keepBoth', 'keepLocal', 'keepRemote']

function showConflictFailure(error: unknown) {
  console.error(error)
  const key = error instanceof ConflictResolutionError ? error.translationKey : 'conflictResolveFailed'
  addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`settings:${key}`) }))
}

/**
 * Splits a diffable text blob (title on the first line, body after) back into a
 * title/text pair so a reviewed text merge can be written onto a note.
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

  const run = useCallback(async (action: () => Promise<void>, successKey: keyof typeof settings) => {
    setBusy(true)
    try {
      await action()
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t(`settings:${successKey}`) }))
    } catch (error) {
      showConflictFailure(error)
    } finally {
      setBusy(false)
    }
  }, [])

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
          onClick={() => void run(() => controller.keepBoth(pair), 'conflictKeptRecovered')}
        />
        <Button
          disabled={busy || !canReviewConflictContent(pair.conflictedCopy)}
          label={t('conflictTrashRecovered')}
          onClick={() => void run(() => controller.keepRemote(pair), 'conflictTrashedRecovered')}
        />
      </div>
    </div>
  )
}

const ConflictRow: FunctionComponent<{
  pair: ComparableConflictPair
  hasSiblings: boolean
  controller: ReturnType<typeof useConflicts>
  application: WebApplication
  aiSettings: ConflictAiSettings
  aiAvailability: { available: boolean; reason?: string }
}> = ({ pair, hasSiblings, controller, application, aiSettings, aiAvailability }) => {
  const { t } = useTranslation('settings')
  const [busy, setBusy] = useState(false)
  const [aiMerging, setAiMerging] = useState(false)
  const [mergeText, setMergeText] = useState<string | null>(null)
  const [mergeSource, setMergeSource] = useState<ComparableConflictPair>()
  // True when the text currently in the merge editor came from the AI (drives the
  // "review the AI's proposal" callout above the editor).
  const [mergeFromAi, setMergeFromAi] = useState(false)

  // Hydrate only versions being reviewed. The controller refreshes its pairs on emission.
  useEffect(() => {
    for (const note of [pair.original, pair.conflictedCopy]) {
      if (!note.protected && isLiteNote(note)) {
        void loadConflictNote(application, note).catch(() => {
          /* Keep the unavailable state and disable resolution. */
        })
      }
    }
  }, [application, pair.original, pair.conflictedCopy])
  const localText = `${pair.conflictedCopy.title}\n${pair.conflictedCopy.text}`
  const remoteText = `${pair.original.title}\n${pair.original.text}`
  const canReview = canReviewConflictContent(pair.original) && canReviewConflictContent(pair.conflictedCopy)
  const canMerge = canMergeConflict(pair)
  const phraseChoices = useMemo(
    () => (canMerge ? getPhraseChoices(remoteText, localText) : undefined),
    [canMerge, remoteText, localText],
  )
  const [showFullDiff, setShowFullDiff] = useState(false)
  // The diff's red side is the original and its green side the copy; say which was this device's edit.
  const versionLabels = useMemo(
    () => labelConflictVersions(pair.original.uuid, [pair.id], (uuid) => readConflictCopyOrigin(uuid)),
    [pair.id, pair.original.uuid],
  )
  const staleDraft =
    mergeSource &&
    (mergeSource.original.payload !== pair.original.payload ||
      mergeSource.conflictedCopy.payload !== pair.conflictedCopy.payload)

  // The AI merge action is only offered when the user has opted in AND the assistant
  // is configured. We surface the reason when it is unavailable.
  const aiMergeEnabled = aiSettings.enabled && aiAvailability.available

  const run = useCallback(async (action: () => Promise<void>, successKey: keyof typeof settings) => {
    setBusy(true)
    try {
      await action()
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t(`settings:${successKey}`) }))
      return true
    } catch (error) {
      showConflictFailure(error)
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  const openManualMerge = useCallback(() => {
    setMergeSource(pair)
    setMergeFromAi(false)
    setMergeText(
      `${pair.original.title}\n${buildManualMergeStartingText(pair.conflictedCopy.text, pair.original.text)}`,
    )
  }, [pair])

  const openAutoMerge = useCallback(() => {
    const result = autoMergeText(pair.conflictedCopy.text, pair.original.text)
    setMergeSource(pair)
    setMergeFromAi(false)
    setMergeText(`${pair.original.title}\n${result.text}`)
    if (!result.clean) {
      addLocalizedToast({ type: ToastType.Regular }, () => ({
        message: i18n.t('settings:conflictOverlapping'),
      }))
    }
  }, [pair])

  const startFrom = (draft: string) => {
    setMergeSource(pair)
    setMergeFromAi(false)
    setMergeText(draft)
  }

  // AI merge: send BOTH versions to the configured provider and load the proposed
  // merge into the editor for REVIEW. Even with fully-automatic apply opted in, we
  // surface the result first when the user manually triggers this action. Falls back
  // to a manual merge (with a toast) when the model returns junk or errors.
  const openAiMerge = useCallback(async () => {
    if (!aiMergeEnabled || !canMerge) {
      return
    }
    setAiMerging(true)
    setMergeSource(pair)
    try {
      const merged = await runAiConflictMerge(application, { localText, remoteText })
      if (merged === null) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:conflictAiUnusable'),
        }))
        setMergeFromAi(false)
        setMergeText(buildManualMergeStartingText(localText, remoteText))
        return
      }
      setMergeFromAi(true)
      setMergeText(merged)
      addLocalizedToast({ type: ToastType.Regular }, () => ({
        message: i18n.t('settings:conflictAiProposed'),
      }))
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t('settings:conflictAiFailed'),
      }))
      setMergeFromAi(false)
      setMergeText(buildManualMergeStartingText(localText, remoteText))
    } finally {
      setAiMerging(false)
    }
  }, [aiMergeEnabled, application, canMerge, localText, pair, remoteText])

  const saveManualMerge = useCallback(() => {
    if (mergeText === null || !mergeSource || staleDraft || !canMerge || hasUnresolvedMergeMarkers(mergeText)) {
      return
    }
    const { title, text } = splitMergedText(mergeText)
    void run(() => controller.saveMerged(mergeSource, title, text), 'conflictMergedSaved').then((saved) => {
      if (saved) {
        setMergeText(null)
        setMergeFromAi(false)
        setMergeSource(undefined)
      }
    })
  }, [canMerge, controller, mergeSource, mergeText, run, staleDraft])

  return (
    <div className="border-border mt-4 rounded border border-solid p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Subtitle>{pair.original.title || t('conflictUntitledNote')}</Subtitle>
        <span className="bg-danger text-danger-contrast rounded px-1.5 py-0.5 text-xs font-bold">
          {t('conflictBadge')}
        </span>
      </div>

      {phraseChoices && (
        <div className="mb-3 flex flex-col gap-2">
          <Text>{t('conflictChoosePhrase')}</Text>
          {(
            [
              ['original', remoteText],
              ['copy', localText],
            ] as const
          ).map(([source, wholeNote]) => (
            <Button key={source} disabled={busy || aiMerging} onClick={() => startFrom(wholeNote)}>
              <span className="block text-start break-words">{phraseChoices[source] || t('conflictOmitPhrase')}</span>
            </Button>
          ))}
          <Button disabled={busy} onClick={() => setShowFullDiff(!showFullDiff)}>
            {t(showFullDiff ? 'conflictHideComparison' : 'conflictShowComparison')}
          </Button>
        </div>
      )}
      {!canReview && <Text>{t('conflictVersionUnavailable')}</Text>}
      {canReview && (!phraseChoices || showFullDiff) && (
        <div className="border-border h-64 overflow-hidden rounded border">
          <RevisionDiffView
            oldContent={pair.original.content}
            newContent={pair.conflictedCopy.content}
            oldLabel={conflictVersionWithOrigin(t('conflictOriginalVersion'), versionLabels.get(pair.original.uuid), t)}
            newLabel={conflictVersionWithOrigin(t('conflictCopyVersion'), versionLabels.get(pair.id), t)}
          />
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {!hasSiblings && (
          <Button
            disabled={busy || !canReview}
            label={t('conflictKeepCopy')}
            onClick={() => void run(() => controller.keepLocal(pair), 'conflictKeptLocal')}
          />
        )}
        <Button
          disabled={busy || !canReview}
          label={t('conflictKeepOriginal')}
          onClick={() => void run(() => controller.keepRemote(pair), 'conflictKeptRemote')}
        />
        <Button
          disabled={busy || !canReview}
          label={t('conflictKeepBoth')}
          onClick={() => void run(() => controller.keepBoth(pair), 'conflictKeptBoth')}
        />
        {canMerge && <Button disabled={busy || aiMerging} label={t('conflictManualMerge')} onClick={openManualMerge} />}
        {canMerge && <Button disabled={busy || aiMerging} label={t('conflictPreviewMerge')} onClick={openAutoMerge} />}
        {canMerge && aiSettings.enabled && (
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

      {canReview && !canMerge && <Text className="mt-2">{t('conflictTextMergeUnavailable')}</Text>}

      {canMerge && mergeText !== null && (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap gap-2">
            <Button small disabled={busy || aiMerging} onClick={() => startFrom(remoteText)}>
              {t('conflictDraftUseOriginal')}
            </Button>
            <Button small disabled={busy || aiMerging} onClick={() => startFrom(localText)}>
              {t('conflictDraftUseCopy')}
            </Button>
            <Button
              small
              disabled={busy || aiMerging}
              onClick={() =>
                startFrom(
                  `${pair.original.title}\n${[pair.original.text, pair.conflictedCopy.text].filter(Boolean).join('\n\n')}`,
                )
              }
            >
              {t('conflictDraftAppendCopy')}
            </Button>
          </div>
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
            aria-label={t('conflictMergeDraft')}
            className="border-border bg-default text-text block h-48 w-full rounded border border-solid px-2 py-1.5 font-mono text-sm"
            value={mergeText}
            onChange={(event) => setMergeText(event.target.value)}
            disabled={busy}
          />
          {staleDraft && <Text className="mt-2">{t('conflictDraftStale')}</Text>}
          <Text className="mt-2">{t('conflictMergeTrashHelp')}</Text>
          <div className="mt-2 flex gap-2">
            <Button
              primary
              disabled={busy || !!staleDraft || hasUnresolvedMergeMarkers(mergeText)}
              label={t('conflictSaveMerged')}
              onClick={saveManualMerge}
            />
            <Button disabled={busy} label={t('conflictCancel')} onClick={() => setMergeText(null)} />
          </div>
        </div>
      )}
    </div>
  )
}

const Conflicts: FunctionComponent<Props> = ({ application, focusCopyUuid }: Props) => {
  const { t } = useTranslation('settings')
  const controller = useConflicts(application)
  const groups = useMemo(() => {
    const ordered = [...controller.pairs]
    const targetIndex = ordered.findIndex((pair) => pair.id === focusCopyUuid)
    if (targetIndex > 0) {
      ordered.unshift(...ordered.splice(targetIndex, 1))
    }
    return groupConflictPairs(ordered)
  }, [controller.pairs, focusCopyUuid])
  const [consolidatingGroup, setConsolidatingGroup] = useState<string>()

  const aiAvailability = getSelectionAIAvailability(application, (key) => t(key))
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
            aria-label={t('conflictAutoResolve')}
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
            aria-label={t('conflictAiEnable')}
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
            aria-label={t('conflictAiAutoApply')}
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
          Array.from(groups, ([id, pairs]) => {
            const original = pairs[0].original
            return (
              <ConflictGroupSection
                key={id}
                id={id}
                pairs={pairs}
                controller={controller}
                application={application}
                aiSettings={aiSettings}
                aiAvailability={aiAvailability}
                consolidatingGroup={consolidatingGroup}
                setConsolidatingGroup={setConsolidatingGroup}
                onOpenInTab={
                  original
                    ? () => {
                        application.preferencesController.closePreferences()
                        application.paneController.openConflictTab(original.uuid, original.title)
                      }
                    : undefined
                }
              />
            )
          })
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

/**
 * One original note's conflicted copies: the group heading, the consolidate action
 * for identical copies, and a merge row per copy. Shared by the Settings conflicts
 * list and the per-note conflict tab.
 */
const ConflictGroupSection: FunctionComponent<{
  id: string
  pairs: ConflictPair[]
  controller: ReturnType<typeof useConflicts>
  application: WebApplication
  aiSettings: ConflictAiSettings
  aiAvailability: { available: boolean; reason?: string }
  consolidatingGroup: string | undefined
  setConsolidatingGroup: (id: string | undefined) => void
  onOpenInTab?: () => void
}> = ({
  id,
  pairs,
  controller,
  application,
  aiSettings,
  aiAvailability,
  consolidatingGroup,
  setConsolidatingGroup,
  onOpenInTab,
}) => {
  const { t } = useTranslation('settings')
  const identical = pairs
    .filter(isComparableConflictPair)
    .filter((pair) => isIdenticalConflict(pair, (note) => application.getItemTags(note)))
  return (
    <section className="border-border mt-4 rounded border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Subtitle>{pairs[0].original?.title || t('conflictVersionGroup', { count: pairs.length })}</Subtitle>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenInTab && <Button small label={t('conflictOpenInNewTab')} onClick={onOpenInTab} />}
          {identical.length > 0 && (
            <Button
              disabled={consolidatingGroup !== undefined}
              onClick={async () => {
                setConsolidatingGroup(id)
                try {
                  await controller.consolidateIdentical(identical)
                  addLocalizedToast({ type: ToastType.Success }, () => ({
                    message: i18n.t('settings:conflictConsolidated'),
                  }))
                } catch (error) {
                  showConflictFailure(error)
                } finally {
                  setConsolidatingGroup(undefined)
                }
              }}
            >
              {t('conflictConsolidateIdentical', { count: identical.length })}
            </Button>
          )}
        </div>
      </div>
      {pairs.map((pair) => {
        // A copy whose original is gone has no second version to compare against,
        // so it gets the recovered-note treatment instead of the diff UI.
        if (!isComparableConflictPair(pair)) {
          return <RecoveredCopyRow key={pair.id} pair={pair} controller={controller} />
        }

        return (
          <ConflictRow
            key={pair.id}
            pair={pair}
            hasSiblings={pairs.length > 1}
            controller={controller}
            application={application}
            aiSettings={aiSettings}
            aiAvailability={aiAvailability}
          />
        )
      })}
    </section>
  )
}

/**
 * The merge tools (diff, keep, manual/auto/AI merge) for one note's conflicted
 * copies, for the note's conflict tab. `focusCopyUuid` moves that copy first.
 */
export const NoteConflictMergePanel: FunctionComponent<{
  application: WebApplication
  originalUuid: string
  focusCopyUuid?: string
}> = observer(({ application, originalUuid, focusCopyUuid }) => {
  const { t } = useTranslation('settings')
  const controller = useConflicts(application)
  const pairs = useMemo(() => {
    const own = controller.pairs.filter((pair) => pair.conflictedCopy.conflictOf === originalUuid)
    const targetIndex = own.findIndex((pair) => pair.id === focusCopyUuid)
    if (targetIndex > 0) {
      own.unshift(...own.splice(targetIndex, 1))
    }
    return own
  }, [controller.pairs, focusCopyUuid, originalUuid])
  const [consolidatingGroup, setConsolidatingGroup] = useState<string>()
  const aiAvailability = getSelectionAIAvailability(application, (key) => t(key))
  const [aiSettings] = useState<ConflictAiSettings>(() => loadConflictAiSettings())

  if (pairs.length === 0) {
    return <Text className="mt-2">{t('conflictNone')}</Text>
  }

  return (
    <ConflictGroupSection
      id={originalUuid}
      pairs={pairs}
      controller={controller}
      application={application}
      aiSettings={aiSettings}
      aiAvailability={aiAvailability}
      consolidatingGroup={consolidatingGroup}
      setConsolidatingGroup={setConsolidatingGroup}
    />
  )
})

export default observer(Conflicts)
