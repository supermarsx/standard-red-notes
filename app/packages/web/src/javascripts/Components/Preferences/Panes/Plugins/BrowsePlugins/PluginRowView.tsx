import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { SmallText, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { ContentType } from '@standardnotes/snjs'
import { PluginListing } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { escapeHtmlString } from '@standardnotes/utils'
import { achievements, METRICS } from '@/Achievements'
import { builtInReplacement } from '../builtInReplacement'

type Props = {
  plugin: PluginListing
}

const PluginRowView: FunctionComponent<Props> = ({ plugin }) => {
  const { t, i18n } = useTranslation('settings')
  const application = useApplication()

  const install = useCallback(async () => {
    const result = await application.pluginsService.installPlugin(plugin).catch((error: unknown) => {
      console.error(error)
      return undefined
    })
    if (!result) {
      void application.alerts.alertV2({ text: i18n.t('settings:pluginsInstallFailed') })
    } else {
      achievements.markEvent(METRICS.pluginInstalled)
      void application.alerts.alertV2({
        text: i18n.t('settings:pluginsInstalled', { name: escapeHtmlString(result.name) }),
      })
    }
  }, [application, plugin, i18n])

  const attribution = plugin.content_type === ContentType.TYPES.Theme ? 'pluginsThemeBy' : 'pluginsNoteTypeBy'

  const replacement = builtInReplacement(plugin)

  return (
    <div className="my-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <Subtitle className="text-info mb-0">{plugin.name}</Subtitle>
        <SmallText className="mb-1">{t(attribution, { publisher: plugin.publisher })}</SmallText>
        {plugin.description && <SmallText className="text-neutral">{plugin.description}</SmallText>}
        {replacement && (
          <SmallText className="text-passive-1 mt-1">
            <strong>{t('pluginsReplacementTitle')}</strong>
            <br />
            {t(replacement.description)}
          </SmallText>
        )}
      </div>

      <Button
        small
        className="cursor-pointer"
        onClick={replacement ? () => application.openPreferences(replacement.pane) : install}
      >
        {t(replacement?.action ?? 'pluginsInstall')}
      </Button>
    </div>
  )
}

export default PluginRowView
