const mockDatabaseDeleteAll = jest.fn()
const mockGetStorageValue = jest.fn()
const mockSetStorageValue = jest.fn()

jest.mock('@standardnotes/react-native-utils', () => ({
  __esModule: true,
  default: { exitApp: jest.fn() },
}))
jest.mock('@standardrednotes/snjs', () => ({
  Environment: { Mobile: 'mobile' },
  Platform: { Android: 'android', Ios: 'ios' },
  RawStorageKey: {},
  namespacedKey: jest.fn(),
  redactLogValue: jest.fn(),
  removeFromArray: jest.fn(),
}))
jest.mock(
  'ColorSchemeObserverService',
  () => ({
    ColorSchemeObserverService: class {},
  }),
  { virtual: true },
)
jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  Appearance: { getColorScheme: jest.fn() },
  AppState: { currentState: 'active' },
  I18nManager: { getConstants: jest.fn() },
  Linking: { canOpenURL: jest.fn() },
  NativeModules: {},
  PermissionsAndroid: { PERMISSIONS: {} },
  Platform: { OS: 'ios' },
  Settings: { get: jest.fn() },
  StatusBar: { setBarStyle: jest.fn() },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  Text: 'Text',
  View: 'View',
}))
jest.mock('react-native-file-viewer', () => ({ __esModule: true, default: {} }))
jest.mock('react-native-fingerprint-scanner', () => ({
  __esModule: true,
  default: { authenticate: jest.fn(), release: jest.fn() },
}))
jest.mock('react-native-flag-secure-android', () => ({ __esModule: true, default: {} }))
jest.mock('react-native-fs', () => ({
  exists: jest.fn(),
  mkdir: jest.fn(),
  TemporaryDirectoryPath: '/tmp',
  unlink: jest.fn(),
  writeFile: jest.fn(),
}))
jest.mock('react-native-privacy-snapshot', () => ({}))
jest.mock('react-native-share', () => ({ __esModule: true, default: { open: jest.fn() } }))
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  AuthorizationStatus: { AUTHORIZED: 1 },
  default: { createChannel: jest.fn() },
}))
jest.mock('../AndroidBackHandlerService', () => ({ AndroidBackHandlerService: class {} }))
jest.mock('../AppStateObserverService', () => ({ AppStateObserverService: class {} }))
jest.mock('../PurchaseManager', () => ({ PurchaseManager: {} }))
jest.mock('./Database/Database', () => ({
  Database: class {
    constructor(private mockIdentifier: string) {}

    deleteAll() {
      return mockDatabaseDeleteAll(this.mockIdentifier)
    }
  },
}))
jest.mock('./Database/LegacyKeyValueStore', () => ({
  LegacyKeyValueStore: class {
    getValue = mockGetStorageValue
    set = mockSetStorageValue
  },
}))
jest.mock('./Keychain', () => ({ __esModule: true, default: {} }))

import { SUPPORTED_LOCALE_CODES } from '../../../web/src/javascripts/Internationalization/Locales'
import { Children, isValidElement } from 'react'
import { WebViewLoadError } from '../WebViewLoadError'
import { showLoadFailForItemIds } from './Database/showLoadFailForItemIds'
import { MobileDevice, MobileDeviceEvent } from './MobileDevice'
import { getNativeAlertCopy, resolveNativeAlertCopy } from './nativeAlertCopy'
import nativeAlertMessages from './nativeAlertMessages.json'

describe('MobileDevice runtime reset', () => {
  function createDevice(rawValues = new Map<string, string>(), events: string[] = []) {
    const keyValueStore = {
      set: jest.fn(async (key: string, value: string) => {
        rawValues.set(key, value)
      }),
      deleteAll: jest.fn(async () => {
        events.push('raw-storage')
        rawValues.clear()
      }),
    }
    const clearRawKeychainValue = jest.fn(async () => {
      events.push('keychain')
    })
    const databases = new Map<string, { deleteAll: () => Promise<void> }>()
    const device = Object.create(MobileDevice.prototype) as MobileDevice
    Object.assign(device, {
      databases,
      keyValueStore,
      mobileDeviceEventObservers: [],
      clearRawKeychainValue,
    })

    return { clearRawKeychainValue, databases, device, keyValueStore }
  }

  it('restores the saved language before handling a WebView startup failure', async () => {
    mockGetStorageValue.mockResolvedValue('ar')
    const device = new MobileDevice()
    await device.interfaceLanguageReady
    expect(device.getAlertCopy()).toBe(nativeAlertMessages.ar)
    expect(mockSetStorageValue).not.toHaveBeenCalled()
  })

  it('uses the system language when the saved native language is invalid', async () => {
    const { Settings } = jest.requireMock('react-native')
    Settings.get.mockImplementation((key: string) => (key === 'AppleLanguages' ? ['ja-JP'] : undefined))
    mockGetStorageValue.mockResolvedValue('unsupported')
    const device = new MobileDevice()
    await device.interfaceLanguageReady
    expect(device.getAlertCopy()).toBe(nativeAlertMessages.ja)
  })

  it('keeps new WebView languages when a saved language resolves late and persists them in order', async () => {
    let resolveSavedLanguage!: (locale: string) => void
    mockGetStorageValue.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveSavedLanguage = resolve
      }),
    )
    let finishFirstWrite!: () => void
    mockSetStorageValue.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishFirstWrite = resolve
      }),
    )
    mockSetStorageValue.mockResolvedValue(undefined)

    const device = new MobileDevice()
    device.setInterfaceLanguage('fr')
    device.setInterfaceLanguage('pt-PT')
    resolveSavedLanguage('ar')
    await device.interfaceLanguageReady

    expect(device.getAlertCopy()).toBe(nativeAlertMessages['pt-PT'])
    expect(mockSetStorageValue).toHaveBeenCalledTimes(1)
    finishFirstWrite()
    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(mockSetStorageValue.mock.calls.map(([, locale]) => locale)).toEqual(['fr', 'pt-PT'])
  })

  it('uses the Android locale for the native authentication prompt, failure notice and dismissal', async () => {
    const { Alert, I18nManager, Platform } = jest.requireMock('react-native')
    const scanner = jest.requireMock('react-native-fingerprint-scanner').default
    const previousPlatform = Platform.OS
    try {
      Platform.OS = 'android'
      I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'pt_BR_#Latn' })
      scanner.authenticate.mockRejectedValueOnce({ name: 'DeviceLocked' })

      await expect(createDevice().device.authenticateWithBiometrics()).resolves.toBe(false)
      expect(scanner.authenticate).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Autentique-se para acessar suas notas.', cancelButton: 'Cancelar' }),
      )
      expect(Alert.alert).toHaveBeenCalledWith(
        'Falha na autenticação',
        'Aguarde 30 segundos antes de tentar novamente.',
        [{ text: 'OK' }],
      )
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it.each(['android', 'ios'])('localizes a biometric lockout that needs a device unlock on %s', async (os) => {
    const { Alert, Platform } = jest.requireMock('react-native')
    const scanner = jest.requireMock('react-native-fingerprint-scanner').default
    const previousPlatform = Platform.OS
    try {
      Platform.OS = os
      scanner.authenticate.mockRejectedValueOnce({ name: 'DeviceLockedPermanent' })
      const { device } = createDevice()
      device.setInterfaceLanguage('fr')

      await expect(device.authenticateWithBiometrics()).resolves.toBe(false)
      expect(Alert.alert).toHaveBeenLastCalledWith(
        'Échec de l’authentification',
        'Déverrouillez votre appareil à l’aide de son code ou d’une autre méthode de verrouillage de l’écran, puis réessayez.',
        [{ text: 'OK' }],
      )
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it('uses the language active when a pending biometric result is presented', async () => {
    const { Alert } = jest.requireMock('react-native')
    const scanner = jest.requireMock('react-native-fingerprint-scanner').default
    let rejectAuthentication!: (reason: { name: string }) => void
    scanner.authenticate.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (rejectAuthentication = reject)),
    )
    const { device } = createDevice()
    device.setInterfaceLanguage('ja')
    const authentication = device.authenticateWithBiometrics()
    expect(scanner.authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ description: nativeAlertMessages.ja.biometricPrompt }),
    )

    device.setInterfaceLanguage('fr')
    rejectAuthentication({ name: 'UserCancel' })
    await expect(authentication).resolves.toBe(false)
    expect(Alert.alert).toHaveBeenLastCalledWith('Échec de l’authentification', 'Réessayez.', [{ text: 'OK' }])
  })

  it('uses the next supported iOS language for links, item IDs and the close confirmation', async () => {
    const { Alert, Linking, Settings } = jest.requireMock('react-native')
    Settings.get.mockImplementation((key: string) => (key === 'AppleLanguages' ? ['fi-FI', 'fr-CA'] : undefined))
    Linking.canOpenURL.mockResolvedValue(false)
    const url = 'https://example.test/?q=$&'
    const { device } = createDevice()

    device.openUrl(url)
    await Promise.resolve()
    expect(Alert.alert).toHaveBeenCalledWith(
      'Impossible d’ouvrir le lien',
      `Impossible d’ouvrir le lien suivant :\n${url}`,
      [{ text: 'OK' }],
    )

    showLoadFailForItemIds(['first-id', 'second-id'])
    expect(Alert.alert).toHaveBeenLastCalledWith(
      'Impossible de charger les éléments',
      expect.stringContaining('Éléments :\nfirst-id\nsecond-id'),
      [{ text: 'OK' }],
    )

    device.exitApp(true)
    expect(Alert.alert).toHaveBeenLastCalledWith(
      'Fermer l’application',
      'Voulez-vous fermer l’application ?',
      [expect.objectContaining({ text: 'Annuler' }), expect.objectContaining({ text: 'Fermer' })],
      { cancelable: true },
    )
  })

  it('chooses the device language for the WebView recovery screen before the app loads', () => {
    const { I18nManager, Platform } = jest.requireMock('react-native')
    const previousPlatform = Platform.OS
    try {
      Platform.OS = 'android'
      I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'pt_BR_#Latn' })
      expect(getNativeAlertCopy()).toMatchObject({
        webViewLoadFailed: 'Não foi possível carregar o aplicativo',
        webViewUpdateMessage:
          'Atualize o Android System WebView para a versão mais recente e abra o aplicativo novamente.',
        webViewUpdate: 'Atualizar',
      })
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it('localizes the native page-load failure while preserving WebView diagnostic values', () => {
    const { Settings } = jest.requireMock('react-native')
    Settings.get.mockImplementation((key: string) => (key === 'AppleLanguages' ? ['ja-JP'] : undefined))
    const { device } = createDevice()
    const domain = 'NSURLErrorDomain'
    const description = 'Source file $& was unavailable'
    const displayedText = (errorView: ReturnType<typeof WebViewLoadError>) =>
      Children.toArray(errorView.props.children).map((child) => {
        return isValidElement<{ children: string }>(child) ? child.props.children : child
      })

    expect(displayedText(WebViewLoadError({ copy: device.getAlertCopy(), domain, code: -1100, description }))).toEqual([
      nativeAlertMessages.ja.webViewLoadFailed,
      'エラードメイン：NSURLErrorDomain',
      'エラーコード：-1100',
      '詳細：Source file $& was unavailable',
    ])

    device.setInterfaceLanguage('de')
    expect(displayedText(WebViewLoadError({ copy: device.getAlertCopy(), code: -1100, description: '' }))).toEqual([
      'Die App konnte nicht geladen werden',
      'Fehlercode: -1100',
    ])
  })

  it('updates native alerts after the app changes language and ignores unknown locales', () => {
    const { Alert, Settings } = jest.requireMock('react-native')
    Settings.get.mockImplementation((key: string) => (key === 'AppleLanguages' ? ['en-US'] : undefined))
    const { device } = createDevice()

    device.setInterfaceLanguage('fr')
    device.setInterfaceLanguage('unsupported')
    expect(device.getAlertCopy().webViewUpdate).toBe('Mettre à jour')
    device.exitApp(true)
    expect(Alert.alert).toHaveBeenLastCalledWith('Fermer l’application', expect.any(String), expect.any(Array), {
      cancelable: true,
    })

    device.setInterfaceLanguage('en-GB')
    device.exitApp(true)
    expect(Alert.alert).toHaveBeenLastCalledWith(
      nativeAlertMessages['en-GB'].closeApp,
      expect.any(String),
      expect.any(Array),
      { cancelable: true },
    )
  })

  it('uses the selected Arabic reading language and isolates diagnostics in the native error screen', () => {
    const { Settings } = jest.requireMock('react-native')
    Settings.get.mockImplementation((key: string) => (key === 'AppleLanguages' ? ['en-US'] : undefined))
    const { device } = createDevice()
    device.setInterfaceLanguage('ar')

    const view = WebViewLoadError({
      copy: device.getAlertCopy(),
      domain: 'NSURLErrorDomain',
      code: -1100,
      description: 'Source file $& was unavailable',
    })
    const text = Children.toArray(view.props.children).filter(
      isValidElement<{ accessibilityLanguage: string; style: unknown; children: string }>,
    )
    expect(text.map(({ props }) => props.accessibilityLanguage)).toEqual(['ar', 'ar', 'ar', 'ar'])
    expect(text.map(({ props }) => props.style)).toEqual(
      Array(4).fill(expect.arrayContaining([{ writingDirection: 'rtl' }])),
    )
    expect(text.map(({ props }) => props.children)).toEqual([
      nativeAlertMessages.ar.webViewLoadFailed,
      'نطاق الخطأ: \u2068NSURLErrorDomain\u2069',
      'رمز الخطأ: \u2068-1100\u2069',
      'الوصف: \u2068Source file $& was unavailable\u2069',
    ])
  })

  it('keeps links and individual item IDs together in Arabic native alerts', async () => {
    const { Alert, Linking } = jest.requireMock('react-native')
    Linking.canOpenURL.mockResolvedValue(false)
    const { device } = createDevice()
    device.setInterfaceLanguage('ar')
    const url = 'https://example.test/a?b=$&'

    device.openUrl(url)
    await Promise.resolve()
    expect(Alert.alert).toHaveBeenLastCalledWith('تعذّر فتح الرابط', `تعذّر فتح الرابط التالي:\n\u2068${url}\u2069`, [
      { text: 'حسنًا' },
    ])

    showLoadFailForItemIds(['first-id', 'second-id'], device.getAlertCopy())
    expect(Alert.alert).toHaveBeenLastCalledWith(
      'تعذّر تحميل العناصر',
      expect.stringContaining('العناصر:\n\u2068first-id\u2069\n\u2068second-id\u2069'),
      [{ text: 'حسنًا' }],
    )
  })

  it('updates the Android file transfers channel when its translated name changes', () => {
    const { I18nManager, Platform } = jest.requireMock('react-native')
    const { createChannel } = jest.requireMock('@notifee/react-native').default
    const previousPlatform = Platform.OS
    try {
      Platform.OS = 'android'
      I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'en-US' })
      createChannel.mockResolvedValue('files')
      const { device } = createDevice()

      device.setInterfaceLanguage('fr')
      device.setInterfaceLanguage('fr')
      expect(createChannel).toHaveBeenCalledTimes(1)
      expect(createChannel).toHaveBeenCalledWith({ id: 'files', name: nativeAlertMessages.fr.fileTransfers })
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it('keeps the localized filename and current interface language in the native file share chooser', async () => {
    const { I18nManager, Platform } = jest.requireMock('react-native')
    const { exists, mkdir, unlink, writeFile } = jest.requireMock('react-native-fs')
    const { createChannel } = jest.requireMock('@notifee/react-native').default
    const { open } = jest.requireMock('react-native-share').default
    const previousPlatform = Platform.OS
    try {
      Platform.OS = 'android'
      I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'pt_BR_#Latn' })
      createChannel.mockResolvedValue('files')
      exists.mockResolvedValue(true)
      const { device } = createDevice()
      const name = 'Cópia de segurança #1.pdf'

      await device.shareBase64AsFile('YQ==', name)
      const [directory] = mkdir.mock.lastCall
      expect(directory).toMatch(/^\/tmp\/standard-red-notes-/)
      expect(writeFile).toHaveBeenLastCalledWith(`${directory}/${name}`, 'YQ==', 'base64')
      expect(open).toHaveBeenLastCalledWith({
        url: `file://${directory}/${encodeURIComponent(name)}`,
        title: 'Compartilhar arquivo',
        failOnCancel: false,
      })
      expect(unlink).toHaveBeenLastCalledWith(directory)

      device.setInterfaceLanguage('zh-CN')
      open.mockRejectedValueOnce(new Error('Share unavailable'))
      await device.shareBase64AsFile('YQ==', name)
      const [nextDirectory] = mkdir.mock.lastCall
      expect(nextDirectory).not.toBe(directory)
      expect(open).toHaveBeenLastCalledWith({
        url: `file://${nextDirectory}/${encodeURIComponent(name)}`,
        title: '分享文件',
        failOnCancel: false,
      })
      expect(unlink).toHaveBeenLastCalledWith(nextDirectory)
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it('covers every app locale and preserves the URL and item-list placeholders', () => {
    expect(Object.keys(nativeAlertMessages).sort()).toEqual([...SUPPORTED_LOCALE_CODES].sort())
    const english = nativeAlertMessages['en-US']
    for (const copy of Object.values(nativeAlertMessages)) {
      expect(Object.keys(copy).sort()).toEqual(Object.keys(english).sort())
      expect(copy.linkUnavailableMessage.match(/\{\{\w+\}\}/g)).toEqual(['{{url}}'])
      expect(copy.itemsCouldNotLoadMessage.match(/\{\{\w+\}\}/g)).toEqual(['{{items}}'])
      expect(copy.shareFile.trim()).not.toBe('')
      expect(copy.webViewLoadFailed.trim()).not.toBe('')
      expect(copy.webViewErrorDomain.match(/\{\{\w+\}\}/g)).toEqual(['{{domain}}'])
      expect(copy.webViewErrorCode.match(/\{\{\w+\}\}/g)).toEqual(['{{code}}'])
      expect(copy.webViewErrorDescription.match(/\{\{\w+\}\}/g)).toEqual(['{{description}}'])
      expect(copy.webViewUpdateMessage.trim()).not.toBe('')
      expect(copy.webViewUpdate.trim()).not.toBe('')
    }
    expect(resolveNativeAlertCopy(['pt-Latn-PT'])).toBe(nativeAlertMessages['pt-PT'])
    expect(resolveNativeAlertCopy(['pt_BR_#Latn'])).toBe(nativeAlertMessages['pt-BR'])
    expect(resolveNativeAlertCopy(['pt_BR@calendar=gregorian'])).toBe(nativeAlertMessages['pt-BR'])
    expect(resolveNativeAlertCopy(['en_GB'])).toBe(nativeAlertMessages['en-GB'])
    expect(resolveNativeAlertCopy([null, 'fi-FI'])).toBe(english)
  })

  it.each([null, undefined, 'unrecognized', 'unknown'])(
    'normalizes unavailable app state %s for the bridge',
    async (state) => {
      const { AppState } = jest.requireMock('react-native')
      const previousState = AppState.currentState
      try {
        AppState.currentState = state
        await expect(createDevice().device.getAppState()).resolves.toBe('unknown')
      } finally {
        AppState.currentState = previousState
      }
    },
  )

  it('updates Android status-bar foreground without the removed background setter', () => {
    const { Platform, StatusBar } = jest.requireMock('react-native')
    const { device } = createDevice()
    const previousPlatform = Platform.OS
    Platform.OS = 'android'
    try {
      device.handleThemeSchemeChange(true, '#101010')
      expect(StatusBar.setBarStyle).toHaveBeenCalledWith('light-content', true)
      device.handleThemeSchemeChange(false, '#ffffff')
      expect(StatusBar.setBarStyle).toHaveBeenLastCalledWith('dark-content', true)
    } finally {
      Platform.OS = previousPlatform
    }
  })

  it('erases supplied and cached workspace databases before raw storage and keychain', async () => {
    const events: string[] = []
    const rawValues = new Map([
      ['unknown-native-row', 'must also be erased'],
      ['descriptor-record', 'workspace metadata'],
    ])
    const { databases, device, keyValueStore } = createDevice(rawValues, events)
    databases.set('cached-workspace', {
      deleteAll: jest.fn(async () => {
        events.push('database:cached-workspace')
      }),
    })
    mockDatabaseDeleteAll.mockImplementation(async (identifier: string) => {
      events.push(`database:${identifier}`)
    })
    await expect(
      device.clearAllDataFromDevice(['workspace-b', 'standardnotes', 'workspace-b', 'workspace-a']),
    ).resolves.toEqual({ killsApplication: false })

    expect(events).toEqual([
      'database:workspace-b',
      'database:standardnotes',
      'database:workspace-a',
      'database:cached-workspace',
      'raw-storage',
      'keychain',
    ])
    expect(mockDatabaseDeleteAll).toHaveBeenCalledTimes(3)
    expect(keyValueStore.deleteAll).toHaveBeenCalledTimes(1)
    expect(rawValues).toEqual(new Map())
    expect(databases.size).toBe(0)
  })

  it('fails stopped before raw storage and keychain when a workspace database cannot be erased', async () => {
    const events: string[] = []
    const { clearRawKeychainValue, databases, device, keyValueStore } = createDevice(new Map(), events)
    mockDatabaseDeleteAll.mockImplementation(async (identifier: string) => {
      events.push(`database:${identifier}`)
      if (identifier === 'standardnotes') {
        throw new Error('metadata erase failed')
      }
    })

    await expect(device.clearAllDataFromDevice(['workspace-a', 'standardnotes', 'workspace-b'])).rejects.toThrow(
      'metadata erase failed',
    )

    expect(events).toEqual(['database:workspace-a', 'database:standardnotes'])
    expect(keyValueStore.deleteAll).not.toHaveBeenCalled()
    expect(clearRawKeychainValue).not.toHaveBeenCalled()
    expect(Array.from(databases.keys())).toEqual(['standardnotes'])
  })

  it('does not clear keychain material when the global raw-storage erase fails', async () => {
    const { clearRawKeychainValue, device, keyValueStore } = createDevice()
    keyValueStore.deleteAll.mockRejectedValueOnce(new Error('raw storage erase failed'))

    await expect(device.clearAllDataFromDevice(['workspace-a'])).rejects.toThrow('raw storage erase failed')

    expect(mockDatabaseDeleteAll).toHaveBeenCalledWith('workspace-a')
    expect(clearRawKeychainValue).not.toHaveBeenCalled()
  })

  it('reports keychain failure only after database and raw storage erasure', async () => {
    const events: string[] = []
    const { clearRawKeychainValue, databases, device } = createDevice(
      new Map([['unknown-native-row', 'value']]),
      events,
    )
    mockDatabaseDeleteAll.mockImplementation(async (identifier: string) => {
      events.push(`database:${identifier}`)
    })
    clearRawKeychainValue.mockImplementationOnce(async () => {
      events.push('keychain')
      throw new Error('keychain erase failed')
    })

    await expect(device.clearAllDataFromDevice(['standardnotes'])).rejects.toThrow('keychain erase failed')

    expect(events).toEqual(['database:standardnotes', 'raw-storage', 'keychain'])
    expect(databases.size).toBe(0)
  })

  it('hard reset requests a WebView recreation without clearing storage', async () => {
    const { clearRawKeychainValue, device, keyValueStore } = createDevice(new Map([['preserved', 'value']]))
    const receiver = jest.fn()
    const clearAllData = jest.spyOn(device, 'clearAllDataFromDevice')
    device.addMobileDeviceEventReceiver(receiver)

    await device.performHardReset()

    expect(receiver).toHaveBeenCalledTimes(1)
    expect(receiver).toHaveBeenCalledWith(MobileDeviceEvent.RequestsWebViewReload)
    expect(clearAllData).not.toHaveBeenCalled()
    expect(keyValueStore.deleteAll).not.toHaveBeenCalled()
    expect(mockDatabaseDeleteAll).not.toHaveBeenCalled()
    expect(clearRawKeychainValue).not.toHaveBeenCalled()
  })
})
