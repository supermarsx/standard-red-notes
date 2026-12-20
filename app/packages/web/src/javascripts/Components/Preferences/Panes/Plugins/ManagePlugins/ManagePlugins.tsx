import { isDefaultPlugin } from '../pluginVisibility'
import { ContentType } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { PackageProvider } from '../PackageProvider'
import PackageEntry from './PackageEntry'
import { AnyPackageType } from '../AnyPackageType'
import { useApplication } from '@/Components/ApplicationProvider'

const loadPlugins = (application: WebApplication) =>
  application.items.getItems([
    ContentType.TYPES.ActionsExtension,
    ContentType.TYPES.Component,
    ContentType.TYPES.Theme,
  ]) as AnyPackageType[]

type Props = {
  pluginsLatestVersions: PackageProvider
  className?: string
}

const ManagePlugins: FunctionComponent<Props> = ({ pluginsLatestVersions, className = '' }) => {
  const { t, i18n } = useTranslation('settings')
  const application = useApplication()

  const [plugins, setPlugins] = useState(() => loadPlugins(application))

  const reloadInstalledPlugins = useCallback(() => setPlugins(loadPlugins(application)), [application])

  useEffect(() => {
    return application.items.streamItems(
      [ContentType.TYPES.Component, ContentType.TYPES.Theme, ContentType.TYPES.ActionsExtension],
      reloadInstalledPlugins,
    )
  }, [application, reloadInstalledPlugins])

  const visiblePlugins = plugins.filter((plugin) => {
    if (!plugin.package_info) {
      return false
    }
    return !isDefaultPlugin({
      identifier: 'identifier' in plugin ? plugin.identifier : plugin.package_info.identifier,
      content_type: plugin.content_type,
    })
  })

  return (
    <div className={className}>
      {visiblePlugins.length === 0 && <div className="text-neutral">{t('pluginsNoneInstalled')}</div>}
      {visiblePlugins.length > 0 && (
        <div className="divide-border divide-y">
          {visiblePlugins
            .sort((e1, e2) =>
              (e1.displayName ?? '').localeCompare(e2.displayName ?? '', i18n.resolvedLanguage, {
                sensitivity: 'base',
              }),
            )
            .map((extension) => {
              return (
                <PackageEntry
                  plugin={extension}
                  latestVersion={pluginsLatestVersions.getVersion(extension)}
                  key={extension.uuid}
                />
              )
            })}
        </div>
      )}
    </div>
  )
}

export default observer(ManagePlugins)
