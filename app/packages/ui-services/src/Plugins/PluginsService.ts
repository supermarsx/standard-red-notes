import {
  ComponentContent,
  ComponentContentSpecialized,
  ComponentInterface,
  FillItemContentSpecialized,
} from '@standardrednotes/models'
import { PluginListing, PluginsList } from './PluginListing'
import { ContentType } from '@standardnotes/domain-core'
import { FindNativeFeature, GetFeatures, ThirdPartyFeatureDescription } from '@standardrednotes/features'
import {
  API_MESSAGE_FAILED_DOWNLOADING_EXTENSION,
  AlertService,
  ItemManagerInterface,
  LegacyApiServiceInterface,
  MutatorClientInterface,
  SyncServiceInterface,
} from '@standardrednotes/services'
import { PluginsServiceInterface } from './PluginsServiceInterface'
import { PureCryptoInterface } from '@standardrednotes/sncrypto-common'
import { isString } from '@standardrednotes/utils'

type DownloadedPackages = {
  [key: string]: PluginListing
}

const pluginErrors = {
  pluginsCatalogConflict: 'Unable to install plugin due to a conflict with a native feature.',
  pluginsExternalConflict: 'Unable to install external plugin due to a conflict with a native feature.',
  pluginsDownloadFailed: API_MESSAGE_FAILED_DOWNLOADING_EXTENSION,
  pluginsInstallFailed: 'Unable to install plugin.',
}

export class PluginsService implements PluginsServiceInterface {
  private originalPlugins?: PluginsList

  constructor(
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private sync: SyncServiceInterface,
    private api: LegacyApiServiceInterface,
    alerts: AlertService,
    private crypto: PureCryptoInterface,
    private presentError: (reason: keyof typeof pluginErrors) => Promise<void> = (reason) =>
      alerts.alert(pluginErrors[reason]),
  ) {}

  /**
   * Standard Red Notes: download the plugins gallery index (`packages.json`)
   * through the SAME-ORIGIN gateway proxy (ApiService.downloadPluginsIndex ->
   * GET /v1/plugins/index) rather than fetching the external plugins CDN
   * directly. The direct cross-origin fetch was blocked by the strict SPA CSP
   * (`connect-src 'self'`), so the gallery never loaded; the gateway now performs
   * the outbound fetch against the operator-configured repo base and returns the
   * index from this origin. The repo URL is configurable server-side (admin
   * `plugins.repoUrl` overlay / PLUGINS_REPO_URL env), defaulting to the Standard
   * Notes repo so behavior is unchanged when unset.
   */
  private async performDownloadPlugins(): Promise<PluginsList> {
    const response = await this.api.downloadPluginsIndex()

    const data = response.data as unknown
    if (!data || (typeof data === 'object' && 'error' in (data as Record<string, unknown>))) {
      throw new Error('Failed to download the plugins list.')
    }

    const parsedData = (isString(data) ? JSON.parse(data) : data) as DownloadedPackages

    return Object.values(parsedData ?? {})
  }

  public async getInstallablePlugins(): Promise<PluginsList> {
    if (this.originalPlugins) {
      return this.filterInstallablePlugins(this.originalPlugins)
    }

    this.originalPlugins = await this.performDownloadPlugins()

    return this.filterInstallablePlugins(this.originalPlugins)
  }

  private filterInstallablePlugins(plugins: PluginsList): PluginsList {
    const filtered = plugins.filter((plugin) => {
      if (!plugin.showInGallery) {
        return false
      }

      const nativeFeature = FindNativeFeature(plugin.identifier)
      if (nativeFeature && !nativeFeature.deprecated) {
        return false
      }

      const existingInstalled = this.items.getDisplayableComponents().find((component) => {
        return component.identifier === plugin.identifier
      })

      return !existingInstalled
    })

    return filtered.sort((a, b) => {
      if (a.name === b.name) {
        return 0
      }

      return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1
    })
  }

  public async installPlugin(
    plugin: PluginListing | ThirdPartyFeatureDescription,
  ): Promise<ComponentInterface | undefined> {
    const isValidContentType = [
      ContentType.TYPES.Component,
      ContentType.TYPES.Theme,
      ContentType.TYPES.ActionsExtension,
      ContentType.TYPES.ExtensionRepo,
    ].includes(plugin.content_type)

    if (!isValidContentType) {
      await this.presentError('pluginsInstallFailed')
      return
    }

    const nativeFeature = FindNativeFeature(plugin.identifier)
    if (nativeFeature && !nativeFeature.deprecated) {
      await this.presentError('pluginsCatalogConflict')
      return
    }

    if (plugin.url) {
      for (const nativeFeature of GetFeatures()) {
        if (plugin.url.includes(nativeFeature.identifier) && !nativeFeature.deprecated) {
          await this.presentError('pluginsCatalogConflict')
          return
        }
      }
    }

    const content = FillItemContentSpecialized<ComponentContentSpecialized, ComponentContent>({
      area: plugin.area,
      name: plugin.name ?? '',
      package_info: plugin,
      valid_until: new Date(plugin.expires_at || 0),
      hosted_url: plugin.url,
    })

    const component = this.items.createTemplateItem<ComponentContent, ComponentInterface>(plugin.content_type, content)

    await this.mutator.insertItem(component)
    void this.sync.sync()

    return component
  }

  public async getPluginDetailsFromUrl(urlOrCode: string): Promise<ThirdPartyFeatureDescription | undefined> {
    let url = urlOrCode
    try {
      url = this.crypto.base64Decode(urlOrCode)
    } catch (err) {
      void err
    }

    const response = await this.api.downloadFeatureUrl(url)
    if (response.data?.error) {
      await this.presentError('pluginsDownloadFailed')
      return undefined
    }

    let rawFeature = response.data as ThirdPartyFeatureDescription

    if (isString(rawFeature)) {
      try {
        rawFeature = JSON.parse(rawFeature)
        // eslint-disable-next-line no-empty
      } catch {}
    }

    if (!rawFeature?.content_type) {
      await this.presentError('pluginsDownloadFailed')
      return undefined
    }

    return rawFeature
  }

  public async installExternalPlugin(
    plugin: PluginListing | ThirdPartyFeatureDescription,
  ): Promise<ComponentInterface | undefined> {
    const nativeFeature = FindNativeFeature(plugin.identifier)
    if (nativeFeature) {
      await this.presentError('pluginsExternalConflict')
      return
    }

    if (plugin.url) {
      for (const nativeFeature of GetFeatures()) {
        if (plugin.url.includes(nativeFeature.identifier)) {
          await this.presentError('pluginsExternalConflict')
          return
        }
      }
    }

    return this.installPlugin(plugin)
  }
}
