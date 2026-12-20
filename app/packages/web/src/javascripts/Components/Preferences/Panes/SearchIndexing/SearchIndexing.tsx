import { FunctionComponent, useCallback, useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { IconType, PrefDefaults, PrefKey } from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import Spinner from '@/Components/Spinner/Spinner'
import Switch from '@/Components/Switch/Switch'
import Dropdown from '@/Components/Dropdown/Dropdown'
import usePreference from '@/Hooks/usePreference'
import {
  DEFAULT_SEARCH_INDEX_SETTINGS,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  SearchIndexSchedulerMode,
  SearchIndexScopeMode,
} from '@/Utils/Items/Search/searchIndexSettings'

type Props = {
  application: WebApplication
}

type RunnerStatus = 'disabled' | 'idle' | 'indexing' | 'stopped'

/** Icon + tint that visually mirrors the current runner status. */
const statusIcon = (status: Exclude<RunnerStatus, 'indexing'>): { type: IconType; className: string } => {
  switch (status) {
    case 'idle':
      return { type: 'check-circle', className: 'text-success' }
    case 'stopped':
      return { type: 'close', className: 'text-danger' }
    case 'disabled':
      return { type: 'eye-off', className: 'text-passive-1' }
  }
}

const NumberPref: FunctionComponent<{
  application: WebApplication
  prefKey:
    PrefKey.MaxIndexedBodyLength | PrefKey.MaxIndexedNotes | PrefKey.SearchMinQueryLength | PrefKey.SearchQueryCacheSize
  label: string
  description: string
  min: number
  max: number
}> = observer(({ application, prefKey, label, description, min, max }) => {
  const value = usePreference(prefKey) as number
  const onChange = useCallback(
    (next: number) => {
      if (!Number.isFinite(next)) {
        return
      }
      const clamped = Math.min(max, Math.max(min, Math.round(next)))
      void application.setPreference(prefKey, clamped as never)
    },
    [application, prefKey, min, max],
  )
  return (
    <div className="mt-3">
      <Subtitle>{label}</Subtitle>
      <Text>{description}</Text>
      <input
        aria-label={label}
        className="border-border bg-default mt-2 w-32 rounded border px-2 py-1.5 text-sm"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
})

/**
 * Standard Red Notes: Search & Indexing pane. The dedicated home for everything
 * about the client-side full-text index of decrypted notes:
 *  - live STATUS (built? entries indexed, indexing in progress, worker vs. main);
 *  - master enable + Start/Stop/Rebuild-now/Purge controls;
 *  - scheduler MODE (on-change / idle / interval / manual) with the interval input;
 *  - inclusion/exclusion SCOPE (whitelist/blacklist by tag);
 *  - the indexing LIMITS (max notes, per-note body cap) and the search prefs that
 *    were already wired (min query length, query cache size).
 *
 * All runtime wiring lives in SearchIndexRunner / ItemListController; this pane is
 * a thin observer + controller of them.
 */
const SearchIndexing: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'navigation'])
  const language = i18n.resolvedLanguage
  const runner = application.searchIndexRunner
  const { settings, status, isRunning, isIndexing, isWorkerKilled, currentJob } = runner
  const indexState = application.itemListController.searchIndexState

  const tags = application.items.getDisplayableTags()
  const tagOptions = useMemo(
    () =>
      tags
        .map((tag) => ({ uuid: tag.uuid, title: tag.title }))
        .sort((a, b) => a.title.localeCompare(b.title, language)),
    [language, tags],
  )
  const selectedTagIds = useMemo(() => new Set(settings.scope.tagIds), [settings.scope.tagIds])

  const handleEnabledToggle = useCallback((value: boolean) => runner.setEnabled(value), [runner])
  const handleStart = useCallback(() => runner.start(), [runner])
  const handleStop = useCallback(() => runner.stop(), [runner])
  const handleRebuild = useCallback(() => void runner.rebuildNow(), [runner])
  const handlePurge = useCallback(async () => {
    if (await confirmDialog({ text: () => i18n.t('settings:indexingPurgeConfirm'), confirmButtonStyle: 'danger' })) {
      runner.purgeIndex()
    }
  }, [runner, i18n])
  const handleKillWorker = useCallback(async () => {
    if (
      await confirmDialog({ text: () => i18n.t('settings:indexingStopWorkerConfirm'), confirmButtonStyle: 'danger' })
    ) {
      runner.killWorker()
    }
  }, [runner, i18n])
  const handleRestartWorker = useCallback(() => runner.restartWorker(), [runner])

  const handleSchedulerModeChange = useCallback(
    (value: string) => runner.setSchedulerMode(value as SearchIndexSchedulerMode),
    [runner],
  )

  const handleIntervalChange = useCallback(
    (value: number) => {
      if (Number.isFinite(value)) {
        runner.setIntervalMinutes(value)
      }
    },
    [runner],
  )

  const handleScopeModeChange = useCallback(
    (value: string) => runner.setScopeMode(value as SearchIndexScopeMode),
    [runner],
  )

  const toggleScopeTag = useCallback(
    (uuid: string) => {
      const next = new Set(settings.scope.tagIds)
      if (next.has(uuid)) {
        next.delete(uuid)
      } else {
        next.add(uuid)
      }
      runner.setScopeTagIds([...next])
    },
    [runner, settings.scope.tagIds],
  )

  const statusLabels = {
    disabled: t('common:disabled'),
    indexing: t('indexingRunning'),
    idle: t('indexingIdle'),
    stopped: t('indexingWorkerStopped'),
  }
  const currentPercent =
    currentJob && currentJob.total > 0
      ? new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
          currentJob.processed / currentJob.total,
        )
      : undefined

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('searchIndexing')}</Title>
          <Text>{t('indexingIntro')}</Text>

          <HorizontalSeparator classes="my-4" />

          <div className="flex items-center justify-between">
            <div className="me-4 flex flex-col">
              <Subtitle>{t('indexingBackground')}</Subtitle>
              <Text>{t('indexingBackgroundHelp')}</Text>
            </div>
            <Switch aria-label={t('indexingBackground')} checked={settings.enabled} onChange={handleEnabledToggle} />
          </div>
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex items-center gap-2">
            <Icon type="search" className="text-info" />
            <Subtitle>{t('indexingStatus')}</Subtitle>
          </div>

          <Text className="mt-1 flex items-center gap-1.5">
            {status === 'indexing' ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <Icon type={statusIcon(status).type} size="small" className={statusIcon(status).className} />
            )}
            <span className="font-bold">{statusLabels[status]}</span>
            {' · '}
            {isRunning ? t('indexingSchedulerActive') : t('indexingSchedulerStopped')}
            {' · '}
            {isWorkerKilled
              ? t('indexingWorkerStopped')
              : indexState.isThreaded
                ? t('indexingWorker')
                : t('indexingMainThread')}
          </Text>

          <Text className="mt-1 flex items-center gap-1.5">
            <Icon type="notes" size="small" className="text-passive-1" />
            {indexState.isBuilt ? (
              <span className="font-bold">{t('indexingIndexedCount', { count: indexState.size })}</span>
            ) : (
              <span>{t('indexingNotBuilt')}</span>
            )}
            {isIndexing && <span>· {t('indexingRebuilding')}</span>}
          </Text>

          {/* Live "current job": what the indexer is chewing through right now. */}
          {isIndexing && currentJob && (
            <Text className="mt-1 flex items-center gap-1.5">
              <Spinner className="h-4 w-4" />
              <span className="font-bold">
                {t('indexingJob', { processed: currentJob.processed, total: currentJob.total })}
              </span>
              {currentPercent && <span>· {currentPercent}</span>}
            </Text>
          )}

          {isWorkerKilled && (
            <Text className="text-danger mt-1 flex items-center gap-1.5">
              <Icon type="warning" size="small" className="text-danger" />
              {t('indexingWorkerFallback')}
            </Text>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={handleStart} disabled={!settings.enabled || isRunning || isWorkerKilled}>
              <span className="flex items-center gap-1.5">
                <Icon type="sync" size="small" />
                {t('indexingStart')}
              </span>
            </Button>
            <Button onClick={handleStop} disabled={!isRunning}>
              <span className="flex items-center gap-1.5">
                <Icon type="close" size="small" />
                {t('indexingStop')}
              </span>
            </Button>
            <Button primary onClick={handleRebuild} disabled={!settings.enabled || isIndexing || isWorkerKilled}>
              <span className="flex items-center gap-1.5">
                {isIndexing ? <Spinner contrast className="h-4 w-4" /> : <Icon type="sync" size="small" />}
                {isIndexing ? t('indexingRebuilding') : t('indexingRebuild')}
              </span>
            </Button>
            <Button colorStyle="danger" onClick={handlePurge} disabled={isIndexing}>
              <span className="flex items-center gap-1.5">
                <Icon type="trash" size="small" />
                {t('indexingPurge')}
              </span>
            </Button>
          </div>

          <HorizontalSeparator classes="my-4" />

          <Subtitle>{t('indexingWorker')}</Subtitle>
          <Text>{t('indexingWorkerHelp')}</Text>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button colorStyle="danger" onClick={handleKillWorker} disabled={isWorkerKilled}>
              <span className="flex items-center gap-1.5">
                <Icon type="close" size="small" />
                {t('indexingStopWorker')}
              </span>
            </Button>
            <Button primary onClick={handleRestartWorker} disabled={!isWorkerKilled}>
              <span className="flex items-center gap-1.5">
                <Icon type="restore" size="small" />
                {t('indexingRestartWorker')}
              </span>
            </Button>
          </div>
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('indexingScheduler')}</Subtitle>
          <Text>{t('indexingSchedulerHelp')}</Text>

          <div className="mt-2 max-w-xs">
            <Dropdown
              label={t('indexingScheduler')}
              items={[
                { label: t('indexingOnChange'), value: 'on-change' },
                { label: t('indexingWhenIdle'), value: 'idle' },
                { label: t('indexingEveryInterval'), value: 'interval' },
                { label: t('indexingManual'), value: 'manual' },
              ]}
              value={settings.schedulerMode === 'off' ? 'manual' : settings.schedulerMode}
              onChange={handleSchedulerModeChange}
              disabled={!settings.enabled}
              fullWidth
            />
          </div>

          {settings.schedulerMode === 'interval' && (
            <div className="mt-3">
              <Subtitle>{t('indexingInterval')}</Subtitle>
              <Text>
                {t('indexingIntervalHelp', {
                  min: MIN_INTERVAL_MINUTES,
                  max: MAX_INTERVAL_MINUTES,
                  defaultInterval: DEFAULT_SEARCH_INDEX_SETTINGS.intervalMinutes,
                })}
              </Text>
              <input
                aria-label={t('indexingInterval')}
                className="border-border bg-default mt-2 w-24 rounded border px-2 py-1.5 text-sm"
                type="number"
                min={MIN_INTERVAL_MINUTES}
                max={MAX_INTERVAL_MINUTES}
                value={settings.intervalMinutes}
                disabled={!settings.enabled}
                onChange={(event) => handleIntervalChange(Number(event.target.value))}
              />
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('indexingScope')}</Subtitle>
          <Text>{t('indexingScopeHelp')}</Text>

          <div className="mt-2 max-w-md">
            <Dropdown
              label={t('indexingScope')}
              items={[
                { label: t('indexingAllNotes'), value: 'all' },
                { label: t('indexingTopicInclude'), value: 'include' },
                { label: t('indexingTopicExclude'), value: 'exclude' },
              ]}
              value={settings.scope.mode}
              onChange={handleScopeModeChange}
              fullWidth
            />
          </div>

          {settings.scope.mode !== 'all' && (
            <div className="mt-3">
              <Subtitle>{t('navigation:tags')}</Subtitle>
              {tagOptions.length === 0 ? (
                <Text className="mt-1">{t('indexingNoTopics')}</Text>
              ) : (
                <div className="border-border mt-1 flex max-h-56 flex-col gap-1 overflow-auto rounded border p-2">
                  {tagOptions.map((tag) => (
                    <label key={tag.uuid} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedTagIds.has(tag.uuid)}
                        onChange={() => toggleScopeTag(tag.uuid)}
                      />
                      <span className="truncate">{tag.title}</span>
                    </label>
                  ))}
                </div>
              )}
              <Text className="text-passive-1 mt-1">
                {t('indexingSelectedTopics', { count: settings.scope.tagIds.length })}
              </Text>
              {settings.scope.tagIds.length === 0 && (
                <Text className="text-passive-1 mt-1">{t('indexingEmptySelection')}</Text>
              )}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('indexingLimits')}</Subtitle>
          <Text>{t('indexingLimitsHelp')}</Text>

          <NumberPref
            application={application}
            prefKey={PrefKey.MaxIndexedNotes}
            label={t('indexingMaxNotes')}
            description={t('indexingMaxNotesHelp', { limit: PrefDefaults[PrefKey.MaxIndexedNotes] })}
            min={100}
            max={1000000}
          />
          <NumberPref
            application={application}
            prefKey={PrefKey.MaxIndexedBodyLength}
            label={t('indexingMaxBody')}
            description={t('indexingMaxBodyHelp', { limit: PrefDefaults[PrefKey.MaxIndexedBodyLength] })}
            min={1000}
            max={1000000}
          />
        </PreferencesSegment>
      </PreferencesGroup>

      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('indexingSearchBehavior')}</Subtitle>
          <Text>{t('indexingSearchHelp')}</Text>

          <NumberPref
            application={application}
            prefKey={PrefKey.SearchMinQueryLength}
            label={t('indexingMinQuery')}
            description={t('indexingMinQueryHelp', { limit: PrefDefaults[PrefKey.SearchMinQueryLength] })}
            min={1}
            max={20}
          />
          <NumberPref
            application={application}
            prefKey={PrefKey.SearchQueryCacheSize}
            label={t('indexingCache')}
            description={t('indexingCacheHelp', { limit: PrefDefaults[PrefKey.SearchQueryCacheSize] })}
            min={0}
            max={1000}
          />
        </PreferencesSegment>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(SearchIndexing)
