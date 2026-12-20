import { ItemInterface } from '@standardrednotes/models'
import { PluginsService } from './PluginsService'
import {
  AlertService,
  ItemManagerInterface,
  LegacyApiServiceInterface,
  MutatorClientInterface,
  SyncServiceInterface,
} from '@standardrednotes/services'
import { PureCryptoInterface } from '@standardrednotes/sncrypto-common'
import { ThirdPartyFeatureDescription } from '@standardrednotes/features'

describe('Plugins Service', () => {
  let itemManager: ItemManagerInterface
  let apiService: LegacyApiServiceInterface
  let pluginsService: PluginsService
  let crypto: PureCryptoInterface
  let mutator: MutatorClientInterface
  let syncService: SyncServiceInterface

  beforeEach(() => {
    apiService = {} as jest.Mocked<LegacyApiServiceInterface>
    apiService.addEventObserver = jest.fn()
    apiService.downloadPluginsIndex = jest.fn()
    itemManager = {} as jest.Mocked<ItemManagerInterface>
    itemManager.getDisplayableComponents = jest.fn().mockReturnValue([])

    crypto = {} as jest.Mocked<PureCryptoInterface>
    crypto.base64Decode = jest.fn()

    itemManager.createTemplateItem = jest.fn().mockReturnValue({})
    itemManager.addObserver = jest.fn()

    let alertService: AlertService
    alertService = {} as jest.Mocked<AlertService>
    alertService.confirm = jest.fn().mockReturnValue(true)
    alertService.alert = jest.fn()

    mutator = {} as jest.Mocked<MutatorClientInterface>
    mutator.createItem = jest.fn()
    mutator.changeComponent = jest.fn().mockReturnValue({} as jest.Mocked<ItemInterface>)
    mutator.setItemsToBeDeleted = jest.fn()
    mutator.changeItem = jest.fn()
    mutator.changeFeatureRepo = jest.fn()

    syncService = {} as jest.Mocked<SyncServiceInterface>
    syncService.sync = jest.fn()

    pluginsService = new PluginsService(itemManager, mutator, syncService, apiService, alertService, crypto)
  })

  describe('getInstallablePlugins', () => {
    it('downloads the index through the same-origin gateway proxy (not a direct CDN fetch)', async () => {
      apiService.downloadPluginsIndex = jest.fn().mockResolvedValue({
        data: {
          'org.example.plugin': {
            identifier: 'org.example.plugin',
            name: 'Example',
            content_type: 'SN|Component',
            area: 'editor-editor',
            version: '1.0.0',
            url: 'https://cdn.example.com/plugin/index.html',
            showInGallery: true,
          },
        },
      })

      const plugins = await pluginsService.getInstallablePlugins()

      expect(apiService.downloadPluginsIndex).toHaveBeenCalledTimes(1)
      expect(plugins).toHaveLength(1)
      expect(plugins[0].identifier).toEqual('org.example.plugin')
    })

    it('throws when the proxy returns an error body', async () => {
      apiService.downloadPluginsIndex = jest.fn().mockResolvedValue({ data: { error: { message: 'nope' } } })

      await expect(pluginsService.getInstallablePlugins()).rejects.toThrow('Failed to download the plugins list.')
    })
  })

  describe('downloadRemoteThirdPartyFeature', () => {
    it('hands a failed metadata download to the caller-provided presenter once', async () => {
      apiService.downloadFeatureUrl = jest.fn().mockResolvedValue({ data: { error: 'failed' } })
      const alert = jest.fn().mockResolvedValue(undefined)
      const present = jest.fn().mockResolvedValue(undefined)
      pluginsService = new PluginsService(
        itemManager,
        mutator,
        syncService,
        apiService,
        { alert } as unknown as AlertService,
        crypto,
        present,
      )

      await expect(pluginsService.getPluginDetailsFromUrl('https://example.com/plugin')).resolves.toBeUndefined()
      expect(present).toHaveBeenCalledTimes(1)
      expect(present).toHaveBeenCalledWith('pluginsDownloadFailed')
      expect(alert).not.toHaveBeenCalled()
    })

    it('reports an unsupported plugin type before returning without installing', async () => {
      const present = jest.fn().mockResolvedValue(undefined)
      mutator.insertItem = jest.fn()
      const service = new PluginsService(
        itemManager,
        mutator,
        syncService,
        apiService,
        {} as AlertService,
        crypto,
        present,
      )
      const plugin = { identifier: 'com.example.plugin', content_type: 'SN|Note' } as ThirdPartyFeatureDescription

      await expect(service.installPlugin(plugin)).resolves.toBeUndefined()
      expect(present).toHaveBeenCalledTimes(1)
      expect(present).toHaveBeenCalledWith('pluginsInstallFailed')
      expect(mutator.insertItem).not.toHaveBeenCalled()
    })

    it('should not allow if identifier matches native identifier', async () => {
      apiService.downloadFeatureUrl = jest.fn().mockReturnValue({
        data: {
          identifier: 'org.standardnotes.bold-editor',
          name: 'Bold Editor',
          content_type: 'SN|Component',
          area: 'editor-editor',
          version: '1.0.0',
          url: 'http://localhost:8005/',
        },
      })

      const installUrl = 'http://example.com'
      crypto.base64Decode = jest.fn().mockReturnValue(installUrl)

      const plugin = await pluginsService.getPluginDetailsFromUrl('some-url')
      expect(plugin).toBeDefined()

      const result = await pluginsService.installExternalPlugin(plugin as ThirdPartyFeatureDescription)
      expect(result).toBeUndefined()
    })

    it('should not allow if url matches native url', async () => {
      apiService.downloadFeatureUrl = jest.fn().mockReturnValue({
        data: {
          identifier: 'org.foo.bar',
          name: 'Bold Editor',
          content_type: 'SN|Component',
          area: 'editor-editor',
          version: '1.0.0',
          url: 'http://localhost:8005/org.standardnotes.bold-editor/index.html',
        },
      })

      const installUrl = 'http://example.com'
      crypto.base64Decode = jest.fn().mockReturnValue(installUrl)

      const plugin = await pluginsService.getPluginDetailsFromUrl('some-url')
      expect(plugin).toBeDefined()

      const result = await pluginsService.installExternalPlugin(plugin as ThirdPartyFeatureDescription)
      expect(result).toBeUndefined()
    })
  })
})
