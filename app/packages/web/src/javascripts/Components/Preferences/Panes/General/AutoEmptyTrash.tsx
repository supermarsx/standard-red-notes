import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import {
  AUTO_EMPTY_TRASH_OPTIONS,
  AutoEmptyTrashInterval,
  autoEmptyTrashStorageScope,
  readAutoEmptyTrashInterval,
  writeAutoEmptyTrashInterval,
} from '@/Services/AutoEmptyTrash/AutoEmptyTrashService'
import { achievements, METRICS } from '@/Achievements'
import { WebApplication } from '@/Application/WebApplication'

/**
 * Standard Red Notes: lets the user choose how long notes may sit in the Trash
 * before they are permanently (and irreversibly) deleted. The choice is stored
 * per-device in localStorage; "Never" disables the feature.
 */
type Props = {
  application: WebApplication
}

const AutoEmptyTrash: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const storageScope = autoEmptyTrashStorageScope(application)
  const [intervalMs, setIntervalMs] = useState<number>(() => readAutoEmptyTrashInterval(storageScope))

  useEffect(() => {
    setIntervalMs(readAutoEmptyTrashInterval(storageScope))
  }, [storageScope])

  const items = useMemo<DropdownItem[]>(
    () =>
      AUTO_EMPTY_TRASH_OPTIONS.map(({ value, duration }) => ({
        value: String(value),
        label: duration
          ? new Intl.NumberFormat(locale, { style: 'unit', unit: duration.unit, unitDisplay: 'long' }).format(
              duration.count,
            )
          : t('autoEmptyTrashOff'),
      })),
    [locale, t],
  )

  const handleChange = useCallback(
    (value: string) => {
      const parsed = Number(value)
      setIntervalMs(parsed)
      writeAutoEmptyTrashInterval(storageScope, parsed)
      // Easter egg: choosing the ten-year option unlocks a hidden achievement.
      if (parsed === AutoEmptyTrashInterval.TenYears) {
        achievements.markEvent(METRICS.decadeOfTrash)
      }
    },
    [storageScope],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('autoEmptyTrashTitle')}</Title>
        <Subtitle>{t('autoEmptyTrashSubtitle')}</Subtitle>

        <Text className="mt-2 mb-3">{t('autoEmptyTrashSchedule')}</Text>

        <Text className="mb-3">
          <strong>{t('autoEmptyTrashWarning')}</strong> {t('autoEmptyTrashRetention', { off: t('autoEmptyTrashOff') })}
        </Text>

        <div className="mt-2 max-w-xs">
          <Dropdown
            label={t('autoEmptyTrashDuration')}
            items={items}
            value={String(intervalMs)}
            onChange={handleChange}
          />
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(AutoEmptyTrash)
