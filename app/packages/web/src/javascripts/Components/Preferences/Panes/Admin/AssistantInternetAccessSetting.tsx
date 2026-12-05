import Button from '@/Components/Button/Button'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { useTranslation } from 'react-i18next'

type Props = { enabled: boolean | undefined; busy: boolean; onChange: (enabled: boolean) => void; onReset: () => void }
export default function AssistantInternetAccessSetting({ enabled, busy, onChange, onReset }: Props) {
  const { t } = useTranslation('settings')
  return (
    <>
      <Title>{t('adminAiConfigInternetTitle')}</Title>
      <Text className="mt-1">{t('adminAiConfigInternetHelp')}</Text>
      {enabled === undefined ? (
        <Text>{t('adminAiConfigInternetUnavailable')}</Text>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={enabled}
              disabled={busy}
              onChange={(event) => onChange(event.target.checked)}
            />
            {t('adminAiConfigInternetAllow')}
          </label>
          <Button label={t('shortcutSettingsReset')} disabled={busy} onClick={onReset} />
        </div>
      )}
    </>
  )
}
