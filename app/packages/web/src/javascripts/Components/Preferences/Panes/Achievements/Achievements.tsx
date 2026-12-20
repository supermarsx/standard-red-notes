import { FunctionComponent, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Icon from '@/Components/Icon/Icon'
import Switch from '@/Components/Switch/Switch'

import { achievements, ACHIEVEMENT_CATEGORIES, METRICS, useAchievements } from '@/Achievements'
import { AchievementProgressEntry } from '@/Achievements/AchievementsService'
import { achievementDescription, achievementName } from '@/Achievements/achievementCopy'

type Props = {
  application: WebApplication
}

type FilterKey = 'all' | 'unlocked' | 'in-progress' | 'locked'

const FILTERS = [
  { key: 'all', label: 'achievementFilterAll' },
  { key: 'unlocked', label: 'achievementFilterUnlocked' },
  { key: 'in-progress', label: 'achievementFilterInProgress' },
  { key: 'locked', label: 'achievementFilterLocked' },
] as const

const categoryLabels = new Map([
  [ACHIEVEMENT_CATEGORIES.Tenure, 'achievementCategoryTenure'],
  [ACHIEVEMENT_CATEGORIES.Writing, 'achievementCategoryWriting'],
  [ACHIEVEMENT_CATEGORIES.Files, 'achievementCategoryFiles'],
  [ACHIEVEMENT_CATEGORIES.Linking, 'achievementCategoryLinking'],
  [ACHIEVEMENT_CATEGORIES.Editor, 'achievementCategoryEditor'],
  [ACHIEVEMENT_CATEGORIES.Safety, 'achievementCategorySafety'],
  [ACHIEVEMENT_CATEGORIES.Sync, 'achievementCategorySync'],
  [ACHIEVEMENT_CATEGORIES.Assistant, 'achievementCategoryAssistant'],
  [ACHIEVEMENT_CATEGORIES.Appearance, 'achievementCategoryAppearance'],
  [ACHIEVEMENT_CATEGORIES.Backups, 'achievementCategoryBackups'],
  [ACHIEVEMENT_CATEGORIES.Extensibility, 'achievementCategoryExtensibility'],
  [ACHIEVEMENT_CATEGORIES.Security, 'achievementCategorySecurity'],
  [ACHIEVEMENT_CATEGORIES.Mishaps, 'achievementCategoryMishaps'],
  [ACHIEVEMENT_CATEGORIES.Learning, 'achievementCategoryLearning'],
  [ACHIEVEMENT_CATEGORIES.Power, 'achievementCategoryPower'],
  [ACHIEVEMENT_CATEGORIES.Organization, 'achievementCategoryOrganization'],
  [ACHIEVEMENT_CATEGORIES.Meta, 'achievementCategoryMeta'],
] as const)

type AchievementCategoryValue = (typeof ACHIEVEMENT_CATEGORIES)[keyof typeof ACHIEVEMENT_CATEGORIES]

const formatUnlockedAt = (locale: string, iso?: string): string | null => {
  if (!iso) {
    return null
  }
  const date = new Date(iso)
  return isNaN(date.getTime()) ? null : date.toLocaleDateString(locale)
}

const isInProgress = (entry: AchievementProgressEntry): boolean =>
  !entry.unlocked && !entry.def.hidden && entry.current > 0

const matchesFilter = (entry: AchievementProgressEntry, filter: FilterKey): boolean => {
  switch (filter) {
    case 'unlocked':
      return entry.unlocked
    case 'locked':
      return !entry.unlocked
    case 'in-progress':
      return isInProgress(entry)
    default:
      return true
  }
}

// Compact grid tile — many of these fit per row, so the whole list is scannable
// instead of one long column of full-width rows.
const AchievementTile: FunctionComponent<{
  entry: AchievementProgressEntry
  recordTimestamps: boolean
  individuallyEnabled: boolean
}> = ({ entry, recordTimestamps, individuallyEnabled }) => {
  const { t, i18n } = useTranslation('settings')
  const { def, current, unlocked, unlockedAt } = entry
  const isMystery = def.hidden && !unlocked

  const name = isMystery ? '???' : achievementName(def)
  const description = isMystery ? t('achievementHiddenHelp') : achievementDescription(def)
  const clampedCurrent = Math.min(current, def.threshold)
  const percent = def.threshold > 0 ? Math.round((clampedCurrent / def.threshold) * 100) : 0
  const unlockedDate = recordTimestamps ? formatUnlockedAt(i18n.resolvedLanguage ?? i18n.language, unlockedAt) : null

  return (
    <div
      className={`focus-within:ring-info flex min-w-0 flex-col gap-2 rounded-lg border p-3 wrap-anywhere focus-within:ring-2 ${
        unlocked ? 'border-info/40 bg-default shadow-sm' : 'border-border bg-contrast'
      } ${individuallyEnabled ? '' : 'opacity-60'}`}
      title={isMystery ? t('achievementHidden') : `${name} — ${description}`}
    >
      <div className="flex items-center gap-2">
        <Icon
          type={unlocked ? 'star-filled' : isMystery ? 'help' : 'star'}
          size="small"
          className={`flex-shrink-0 ${unlocked ? 'text-info' : 'text-passive-1'}`}
        />
        <span className={`min-w-0 flex-grow text-sm font-bold ${unlocked ? 'text-text' : 'text-passive-1'}`}>
          {name}
        </span>
        {unlocked && <Icon type="check-circle-filled" size="small" className="text-success flex-shrink-0" />}
        <Switch
          aria-label={t('achievementToggleEntry', { name: isMystery ? t('achievementHidden') : name })}
          className="flex-shrink-0"
          checked={individuallyEnabled}
          onChange={(checked) => achievements.setAchievementEnabled(def.id, checked)}
        />
      </div>

      <p className={`m-0 flex-grow text-xs leading-relaxed ${unlocked ? 'text-neutral' : 'text-passive-1'}`}>
        {description}
      </p>

      {unlocked
        ? unlockedDate && (
            <div className="text-passive-1 text-xs tabular-nums">
              {t('achievementUnlockDate', { date: unlockedDate })}
            </div>
          )
        : !isMystery && (
            <div>
              <div className="bg-passive-3 h-1.5 w-full overflow-hidden rounded-full">
                <div className="bg-info h-full rounded-full" style={{ width: `${percent}%` }} />
              </div>
              <div className="text-passive-1 mt-1 text-xs tabular-nums">
                {t('achievementProgress', { current: clampedCurrent, total: def.threshold })}
              </div>
            </div>
          )}
    </div>
  )
}

const Achievements: FunctionComponent<Props> = (_props: Props) => {
  const { t, i18n } = useTranslation('settings')
  const { progress, config, unlockedCount, total } = useAchievements()

  // Count each time the user opens the Achievements pane (drives the
  // "Trophy Polisher" achievement). Once per mount.
  useEffect(() => {
    achievements.increment(METRICS.achievementsViewed)
  }, [])

  const [filter, setFilter] = useState<FilterKey>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const counts = useMemo(
    () => ({
      all: progress.length,
      unlocked: progress.filter((entry) => entry.unlocked).length,
      'in-progress': progress.filter(isInProgress).length,
      locked: progress.filter((entry) => !entry.unlocked).length,
    }),
    [progress],
  )

  // Group the (filtered) achievements by category, preserving definition order.
  const byCategory = useMemo(() => {
    const groups = new Map<string, AchievementProgressEntry[]>()
    for (const entry of progress) {
      if (!matchesFilter(entry, filter)) {
        continue
      }
      const list = groups.get(entry.def.category) ?? []
      list.push(entry)
      groups.set(entry.def.category, list)
    }
    return Array.from(groups.entries())
  }, [progress, filter])

  const overallPercent = total > 0 ? Math.round((unlockedCount / total) * 100) : 0
  const percentageLabel = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language, { style: 'percent' }).format(
    overallPercent / 100,
  )

  const toggleCategory = (category: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(category)) {
        next.delete(category)
      } else {
        next.add(category)
      }
      return next
    })

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('achievements')}</Title>
          <Text>{t('achievementIntro')}</Text>

          <div className="border-border bg-contrast mt-4 flex items-center gap-3 rounded-lg border p-4">
            <Icon
              type="star-filled"
              size="large"
              className="text-info hidden shrink-0 @min-[24rem]/settings-pane:block"
            />
            <div className="min-w-0 flex-grow">
              <div className="text-text text-lg font-bold">
                {t('achievementSummary', { unlocked: unlockedCount, total })}
              </div>
              <div className="bg-passive-3 mt-2 h-2 w-full overflow-hidden rounded-full">
                <div className="bg-info h-full rounded-full" style={{ width: `${overallPercent}%` }} />
              </div>
            </div>
            <div className="text-info flex-shrink-0 text-2xl font-bold">{percentageLabel}</div>
          </div>

          <div className="mt-5 grid gap-4 @min-[54rem]/settings-pane:grid-cols-3">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col wrap-anywhere">
                <Subtitle>{t('achievementTrack')}</Subtitle>
                <Text className="text-passive-0">{t('achievementTrackHelp')}</Text>
              </div>
              <Switch
                aria-label={t('achievementTrack')}
                checked={config.enabled}
                onChange={(checked) => achievements.setMasterEnabled(checked)}
              />
            </div>

            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col wrap-anywhere">
                <Subtitle>{t('achievementRecordTime')}</Subtitle>
                <Text className="text-passive-0">{t('achievementRecordTimeHelp')}</Text>
              </div>
              <Switch
                aria-label={t('achievementRecordTime')}
                checked={config.recordTimestamps}
                onChange={(checked) => achievements.setRecordTimestamps(checked)}
              />
            </div>

            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col wrap-anywhere">
                <Subtitle>{t('achievementNotifications')}</Subtitle>
                <Text className="text-passive-0">{t('achievementNotificationsHelp')}</Text>
              </div>
              <Switch
                aria-label={t('achievementNotifications')}
                checked={config.showUnlockToasts}
                onChange={(checked) => achievements.setShowUnlockToasts(checked)}
              />
            </div>
          </div>

          {/* Filter — scope the (otherwise long) list to what you care about. */}
          <div className="mt-5 flex flex-wrap gap-1.5">
            {FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold motion-safe:transition-colors ${
                  filter === key
                    ? 'border-info bg-info text-info-contrast'
                    : 'border-border bg-default text-passive-0 hover:text-text'
                }`}
              >
                {t('achievementFilterCount', { label: t(label), countLabel: counts[key] })}
              </button>
            ))}
          </div>
        </PreferencesSegment>

        {byCategory.length === 0 ? (
          <PreferencesSegment>
            <div className="text-passive-1 py-6 text-center text-sm">{t('achievementEmpty')}</div>
          </PreferencesSegment>
        ) : (
          byCategory.map(([category, entries]) => {
            const isCollapsed = collapsed.has(category)
            const unlockedInCategory = entries.filter((entry) => entry.unlocked).length
            const label = categoryLabels.get(category as AchievementCategoryValue)
            return (
              <PreferencesSegment key={category} classes="border-border mt-5 border-t pt-3">
                <button
                  type="button"
                  data-settings-section={label ? t(label) : category}
                  onClick={() => toggleCategory(category)}
                  className="hover:bg-contrast flex w-full items-center gap-2 rounded px-1 py-2 text-start motion-safe:transition-colors"
                  aria-expanded={!isCollapsed}
                >
                  <Icon
                    type={isCollapsed ? 'chevron-right' : 'chevron-down'}
                    size="small"
                    className={`text-passive-1 flex-shrink-0 ${isCollapsed ? 'rtl:-scale-x-100' : ''}`}
                  />
                  <span className="text-text min-w-0 flex-grow font-semibold wrap-anywhere">
                    {label ? t(label) : category}
                  </span>
                  <span className="bg-contrast text-passive-1 shrink-0 rounded-full px-2 py-1 text-xs font-semibold tabular-nums">
                    {t('achievementProgress', { current: unlockedInCategory, total: entries.length })}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="achievement-grid mt-2 grid grid-cols-1 gap-3 @min-[38rem]/settings-pane:grid-cols-2 @min-[56rem]/settings-pane:grid-cols-3">
                    {entries.map((entry) => (
                      <AchievementTile
                        key={entry.def.id}
                        entry={entry}
                        recordTimestamps={config.recordTimestamps}
                        individuallyEnabled={config.perAchievement[entry.def.id] !== false}
                      />
                    ))}
                  </div>
                )}
              </PreferencesSegment>
            )
          })
        )}
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(Achievements)
