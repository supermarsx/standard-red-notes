import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { SmallText, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { ContentType } from '@standardnotes/snjs'
import { PluginListing } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback } from 'react'
import { achievements, METRICS } from '@/Achievements'
import { builtInReplacement } from '../builtInReplacement'

type Props = {
  plugin: PluginListing
}

const PluginRowView: FunctionComponent<Props> = ({ plugin }) => {
  const application = useApplication()

  const install = useCallback(async () => {
    const result = await application.pluginsService.installPlugin(plugin)
    if (!result) {
      void application.alerts.alertV2({ text: 'Failed to install plugin' })
    } else {
      achievements.markEvent(METRICS.pluginInstalled)
      void application.alerts.alertV2({ text: `${result.name} has been successfully installed.` })
    }
  }, [application, plugin])

  const pluginType = plugin.content_type === ContentType.TYPES.Theme ? 'theme' : 'note type'

  const hasSubscription = application.hasValidFirstPartySubscription()
  const replacement = builtInReplacement(plugin)

  return (
    <div className="my-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <Subtitle className="text-info mb-0">{plugin.name}</Subtitle>
        <SmallText className="mb-1">
          A <strong>{pluginType}</strong> by {plugin.publisher}
        </SmallText>
        {plugin.description && <SmallText className="text-neutral">{plugin.description}</SmallText>}
        {replacement && (
          <SmallText className="text-passive-1 mt-1">
            <strong>Built-in alternative · Redundant</strong>
            <br />
            {replacement.description}
          </SmallText>
        )}
      </div>

      <Button
        disabled={!replacement && !hasSubscription}
        small
        className="cursor-pointer"
        onClick={replacement ? () => application.openPreferences(replacement.pane) : install}
      >
        {replacement?.action ?? 'Install'}
      </Button>
    </div>
  )
}

export default PluginRowView
