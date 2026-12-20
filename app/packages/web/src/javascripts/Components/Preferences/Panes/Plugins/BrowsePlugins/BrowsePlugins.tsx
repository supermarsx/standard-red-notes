import { isDefaultPlugin } from '../pluginVisibility'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import PreferencesSegment from '../../../PreferencesComponents/PreferencesSegment'
import { useApplication } from '@/Components/ApplicationProvider'
import { PluginsList } from '@standardrednotes/ui-services'
import PluginRowView from './PluginRowView'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { ContentType } from '@standardrednotes/snjs'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'

const BrowsePlugins: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()

  const [plugins, setPlugins] = useState<PluginsList | null>(null)

  const [loadError, setLoadError] = useState(false)
  const reloadPlugins = useCallback(() => {
    setLoadError(false)
    application.pluginsService
      .getInstallablePlugins()
      .then((list) => setPlugins(list.filter((plugin) => !isDefaultPlugin(plugin))))
      .catch((error: unknown) => {
        console.error(error)
        setLoadError(true)
      })
  }, [application])

  useEffect(() => {
    reloadPlugins()
  }, [reloadPlugins])

  useEffect(() => {
    return application.items.streamItems([ContentType.TYPES.Component, ContentType.TYPES.Theme], reloadPlugins)
  }, [application, reloadPlugins])

  return (
    <div className="relative">
      <PreferencesSegment>
        <Title>{t('pluginsBrowse')}</Title>
        <Text className="text-neutral">{t('pluginsBrowseHelp')}</Text>

        {loadError && (
          <p className="text-danger" role="alert">
            {t('pluginsListFailed')}
          </p>
        )}
        {!loadError && !plugins && <SkeletonList className="my-4" rowClassName="h-12" />}

        <div className="mt-2">
          {plugins?.map((plugin, index) => {
            return (
              <div key={plugin.name}>
                <PluginRowView plugin={plugin} />
                {index < plugins.length - 1 && <HorizontalSeparator />}
              </div>
            )
          })}
        </div>
      </PreferencesSegment>
      <HorizontalSeparator />
      <Text className="text-danger mt-4">{t('pluginsBrowseWarning')}</Text>
    </div>
  )
}

export default observer(BrowsePlugins)
