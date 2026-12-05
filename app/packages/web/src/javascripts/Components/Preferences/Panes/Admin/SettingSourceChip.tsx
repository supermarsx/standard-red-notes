import { useTranslation } from 'react-i18next'
import { settingSource, settingSourceChipClass, settingSourceLabelKey } from './adminHelpers'

export default function SettingSourceChip({
  sources,
  keys,
}: {
  sources: Record<string, string> | null
  keys: string[]
}) {
  const { t } = useTranslation('settings')
  const source = settingSource(sources, ...keys)

  return (
    <span
      title={t('adminSettingSourceHelp')}
      data-localize-tooltip=""
      className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${settingSourceChipClass(source)}`}
    >
      {t(settingSourceLabelKey(source))}
    </span>
  )
}
