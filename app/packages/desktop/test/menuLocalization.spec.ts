import test from 'ava'
import { readdir, readFile } from 'node:fs/promises'
import { createLanguageNameFormatter, SUPPORTED_LOCALE_CODES } from '@web/Internationalization/Locales'
import {
  getDesktopInterfaceLanguage,
  homeServerConfigurationInfo,
  initializeStrings,
  menuRoleLabel,
  plaintextBackupNames,
  setDesktopInterfaceLanguage,
  stringsForLocale,
} from '../app/javascripts/Main/Strings'
import { DirectoryManager } from '../app/javascripts/Main/Directory/DirectoryManager'
import { HomeServerManager } from '../app/javascripts/Main/HomeServer/HomeServerManager'
import type { FilesManagerInterface } from '../app/javascripts/Main/File/FilesManagerInterface'
import dialogCatalogs from '../app/javascripts/Main/Strings/dialogCatalogs.json'
import menuCatalogs from '../app/javascripts/Main/Strings/menuCatalogs.json'
import menuRoleCatalogs from '../app/javascripts/Main/Strings/menuRoleCatalogs.json'
import linuxPasswordAccessCatalogs from '../app/javascripts/Renderer/linuxPasswordAccessCatalogs.json'
import {
  localizeDesktopTitleBar,
  observeDesktopTitleBarLanguage,
} from '../app/javascripts/Renderer/localizeDesktopTitleBar'
import titleBarCatalogs from '../app/javascripts/Renderer/titleBarCatalogs.json'

test('localises each custom title bar control and updates the same buttons when the language changes', async (t) => {
  t.deepEqual(Object.keys(titleBarCatalogs).sort(), [...SUPPORTED_LOCALE_CODES].sort())
  const buttons = new Map<string, Map<string, string>>([
    ['menu-btn', new Map()],
    ['min-btn', new Map()],
    ['max-btn', new Map()],
    ['close-btn', new Map()],
  ])
  const html = await readFile(new URL('../app/index.html', import.meta.url), 'utf8')
  for (const id of buttons.keys()) {
    t.true(html.includes(`<button id="${id}">`))
  }
  const document = {
    getElementById(id: string) {
      const attributes = buttons.get(id)
      return attributes ? ({ setAttribute: attributes.set.bind(attributes) } as unknown as HTMLElement) : null
    },
  }
  for (const locale of SUPPORTED_LOCALE_CODES) {
    buttons.forEach((attributes) => attributes.clear())
    localizeDesktopTitleBar(document, locale)
    for (const [id, attributes] of buttons) {
      t.truthy(attributes.get('aria-label')?.trim(), `${locale}/${id}`)
      t.is(attributes.get('title'), attributes.get('aria-label'), `${locale}/${id}`)
    }
  }
  localizeDesktopTitleBar(document, 'en-GB')
  t.is(buttons.get('min-btn')?.get('aria-label'), 'Minimise window')
  localizeDesktopTitleBar(document, 'zh-CN')
  t.is(buttons.get('min-btn')?.get('aria-label'), '最小化窗口')
  t.is(buttons.get('max-btn')?.get('aria-label'), '最大化或还原窗口')
})

test('applies the startup language before the web interface sets its language', (t) => {
  const documentElement = { lang: '' }
  const labels = new Map<string, string>()
  const relayed: string[] = []
  let update: () => void = () => {
    throw new Error('Language observer was not installed')
  }
  let disconnected = false
  const document = {
    documentElement,
    defaultView: {
      MutationObserver: class {
        constructor(callback: () => void) {
          update = callback
        }
        observe(element: unknown, options: MutationObserverInit) {
          t.is(element, documentElement)
          t.deepEqual(options.attributeFilter, ['lang'])
        }
        disconnect() {
          disconnected = true
        }
      },
    },
    getElementById: (id: string) => ({
      setAttribute: (name: string, value: string) => labels.set(`${id}:${name}`, value),
    }),
  } as unknown as Document

  const stop = observeDesktopTitleBarLanguage(document, (locale) => relayed.push(locale), 'en-GB')
  t.is(labels.get('min-btn:aria-label'), 'Minimise window')
  t.deepEqual(relayed, ['en-GB'])

  documentElement.lang = 'zh-CN'
  update()
  t.is(labels.get('min-btn:aria-label'), '最小化窗口')
  documentElement.lang = ''
  update()
  t.deepEqual(relayed, ['en-GB', 'zh-CN'])

  stop()
  t.true(disconnected)
})

test('localises every part of the Linux password service prompt', async (t) => {
  const html = await readFile(new URL('../app/grantLinuxPasswordsAccess.html', import.meta.url), 'utf8')
  const copyKeys = Array.from(html.matchAll(/data-copy="(\w+)"/g), ([, key]) => key).sort()
  t.true(copyKeys.includes('title'))
  t.true(copyKeys.includes('alternateNames'))
  t.true(html.includes('<span id="snap-name">standard-red-notes</span>:password-manager-service'))
  t.deepEqual(
    Object.keys(linuxPasswordAccessCatalogs).sort(),
    SUPPORTED_LOCALE_CODES.filter((locale) => !locale.startsWith('en-')).sort(),
  )

  for (const [locale, copy] of Object.entries(linuxPasswordAccessCatalogs)) {
    t.deepEqual(Object.keys(copy).sort(), copyKeys, locale)
    for (const [key, translation] of Object.entries(copy)) {
      t.truthy(translation.trim(), `${locale}/${key}`)
    }
  }
})

test('all non-English desktop locales cover the native menu roles and preserve the application name', (t) => {
  const nonEnglish = SUPPORTED_LOCALE_CODES.filter((locale) => locale !== 'en-US' && locale !== 'en-GB')
  t.deepEqual(Object.keys(menuRoleCatalogs).sort(), nonEnglish.sort())
  const roles = Object.keys(menuRoleCatalogs.fr).sort()
  const appName = 'Standard Red Notes $&'

  for (const locale of nonEnglish) {
    const copy = stringsForLocale(locale)
    t.deepEqual(Object.keys(copy.menuRoles).sort(), roles, locale)
    for (const role of roles) {
      const label = menuRoleLabel(role, appName, copy)
      t.truthy(label, `${locale}/${role}`)
      t.is(label?.includes(appName), ['about', 'hide', 'quit'].includes(role), `${locale}/${role}`)
    }
  }

  t.is(menuRoleLabel('pasteAndMatchStyle', appName, stringsForLocale('fr-CA')), 'Coller et adapter le style')
  t.is(menuRoleLabel('minimize', appName, stringsForLocale('en-GB')), 'Minimise')
  t.is(menuRoleLabel('copy', appName, stringsForLocale('en-US')), 'Copy')
  t.is(menuRoleLabel('copy', appName, stringsForLocale('en-GB')), 'Copy')
})

test('all supported non-US desktop menu locales cover the same labels and templates', (t) => {
  t.deepEqual(Object.keys(menuCatalogs).sort(), SUPPORTED_LOCALE_CODES.filter((locale) => locale !== 'en-US').sort())

  const keys = <T extends object>(object: T) => Object.keys(object).sort()
  const english = stringsForLocale('en-US')
  const dynamicMenuKeys = [
    'installPendingUpdate',
    'lastUpdateCheck',
    'version',
    'yourVersion',
    'latestVersion',
    'viewReleaseNotes',
  ] as const
  for (const [locale, copy] of Object.entries(menuCatalogs)) {
    t.deepEqual(keys(copy.appMenu), keys(english.appMenu), locale)
    t.deepEqual(keys(copy.appMenu.preferencesChanged), keys(english.appMenu.preferencesChanged), locale)
    t.deepEqual(keys(copy.appMenu.security), keys(english.appMenu.security), locale)
    t.deepEqual(keys(copy.contextMenu), keys(english.contextMenu), locale)
    t.deepEqual(keys(copy.tray), keys(english.tray), locale)
    for (const key of dynamicMenuKeys) {
      t.deepEqual(copy.appMenu[key].match(/\{\{\w+\}\}/g), ['{{value}}'], `${locale}/${key}`)
    }
  }
})

test('uses regional desktop copy and formats menu timestamps in the matching locale', (t) => {
  const date = new Date('2026-01-02T03:04:05.000Z')
  const pt = stringsForLocale('pt_PT')
  const br = stringsForLocale('pt-BR')
  const fr = stringsForLocale('fr-CA')
  t.is(pt.appMenu.openDownloadLocation, 'Abrir a pasta de transferências')
  t.is(br.appMenu.openDownloadLocation, 'Abrir a pasta de downloads')
  t.is(stringsForLocale('pt-Latn-BR').appMenu.openDownloadLocation, br.appMenu.openDownloadLocation)
  t.is(stringsForLocale(' en_Latn_GB ').appMenu.minimize, 'Minimise')
  t.is(pt.appMenu.lastUpdateCheck(date), `Última verificação: ${date.toLocaleString('pt-PT')}`)
  t.is(fr.appMenu.installPendingUpdate('1.2.3+$&'), 'Installer la mise à jour en attente (1.2.3+$&)')
  t.is(fr.contextMenu.noSuggestions, 'Aucune suggestion')
  t.is(fr.tray.quit, 'Quitter')
  t.is(stringsForLocale('en-GB').appMenu.minimize, 'Minimise')
  t.is(stringsForLocale('fi-FI').appMenu.edit, 'Edit')
})

test('all supported desktop locales include updater, extension and backup labels', (t) => {
  t.deepEqual(Object.keys(dialogCatalogs).sort(), Object.keys(menuCatalogs).sort())
  const english = stringsForLocale('en-US')
  const marker = '3.2.1+$&'

  for (const locale of SUPPORTED_LOCALE_CODES) {
    const { updates, extensions, selectFolder, plaintextBackup } = stringsForLocale(locale)
    t.truthy(selectFolder.trim(), locale)
    t.truthy(plaintextBackup.untitled.trim(), locale)
    t.truthy(plaintextBackup.untagged.trim(), locale)
    for (const key of Object.keys(english.updates) as (keyof typeof updates)[]) {
      t.true(key in updates, `${locale}/${key}`)
      const group = updates[key]
      if (typeof group === 'object') {
        t.deepEqual(Object.keys(group).sort(), Object.keys(english.updates[key]).sort())
      }
    }
    t.deepEqual(Object.keys(extensions).sort(), Object.keys(english.extensions).sort())
    for (const message of [
      updates.finishedChecking.error(marker),
      updates.finishedChecking.updateAvailable(marker),
      updates.finishedChecking.noUpdateAvailable(marker),
      updates.updateReady.message(marker),
      updates.updateNotification.body(marker),
    ]) {
      t.true(message.includes(marker), locale)
      t.false(message.includes('{{value}}'), locale)
    }
    t.deepEqual(updates.downloadNotification.body.match(/\{\w+\}/g)?.sort(), ['{appName}', '{version}'], locale)
  }
})

test('native startup uses the last interface language and desktop actions follow language changes', async (t) => {
  initializeStrings('en-US', ['en-GB'], 'fr')
  t.is(getDesktopInterfaceLanguage(), 'fr')
  t.deepEqual(plaintextBackupNames(), { untitled: 'Sans titre', untagged: 'Sans étiquette' })
  const labels: (string | undefined)[] = []
  const savedConfigurations: unknown[] = []
  const filesManager: Pick<FilesManagerInterface, 'openDirectoryPicker' | 'ensureDirectoryExists' | 'writeJSONFile'> = {
    async openDirectoryPicker(buttonLabel) {
      labels.push(buttonLabel)
      return undefined
    },
    async ensureDirectoryExists() {},
    async writeJSONFile(_filepath, data) {
      savedConfigurations.push(data)
    },
  }

  const directoryManager = new DirectoryManager(filesManager as FilesManagerInterface)
  const homeServer = new HomeServerManager({} as Electron.WebContents, filesManager as FilesManagerInterface)
  await homeServer.setHomeServerDataLocation('.homeserver')
  const configuration = { databaseEngine: 'sqlite', port: 3127, jwtSecret: 'test-secret' }
  t.is(await directoryManager.presentDirectoryPickerForLocationChangeAndTransferOld('.homeserver'), undefined)
  await homeServer.setHomeServerConfiguration(JSON.stringify(configuration))
  t.true(setDesktopInterfaceLanguage('pt-PT'))
  t.false(setDesktopInterfaceLanguage('invalid'))
  t.false(setDesktopInterfaceLanguage('pt-PT'))
  t.is(getDesktopInterfaceLanguage(), 'pt-PT')
  t.deepEqual(plaintextBackupNames(), { untitled: 'Sem título', untagged: 'Sem etiqueta' })
  t.is(await directoryManager.presentDirectoryPickerForLocationChangeAndTransferOld('.homeserver'), undefined)
  t.deepEqual(labels, ['Sélectionner un dossier', stringsForLocale('pt-PT').selectFolder])
  t.is(await directoryManager.getDirectoryManagerLastErrorMessage(), undefined)
  await homeServer.setHomeServerConfiguration(JSON.stringify(configuration))
  t.deepEqual(savedConfigurations, [
    { version: '1.0.0', configuration, info: homeServerConfigurationInfo('fr') },
    { version: '1.0.0', configuration, info: homeServerConfigurationInfo('pt-PT') },
  ])
})

test('includes the plaintext warning and restore instructions in every desktop language', (t) => {
  const english = homeServerConfigurationInfo('en-US')
  t.deepEqual(homeServerConfigurationInfo('en-GB'), english)
  t.deepEqual(homeServerConfigurationInfo('unsupported'), english)
  t.deepEqual(homeServerConfigurationInfo('fr-CA'), homeServerConfigurationInfo('fr'))
  for (const locale of SUPPORTED_LOCALE_CODES.filter((language) => !language.startsWith('en'))) {
    const copy = homeServerConfigurationInfo(locale)
    for (const key of ['warning', 'information', 'instructions'] as const) {
      t.true(copy[key].trim().length > 0, `${locale}: ${key}`)
      t.not(copy[key], english[key], `${locale}: ${key}`)
    }
  }
})

test('formats dictionary names by interface locale and preserves labels for unrecognized codes', (t) => {
  const french = createLanguageNameFormatter('fr')
  const english = createLanguageNameFormatter('en-US')
  t.is(french('en-US', 'English, United States'), 'anglais américain')
  t.is(english('en-US', 'English, United States'), 'American English')
  t.is(french('not_a_valid_tag', 'Custom dictionary'), 'Custom dictionary')
})

test('ships macOS camera and microphone permission copy for every desktop language', async (t) => {
  const manifestUrl = new URL('../package.json', import.meta.url)
  const { build } = JSON.parse(await readFile(manifestUrl, 'utf8'))
  const permissionKeys = ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription']
  for (const key of permissionKeys) {
    t.truthy(build.mac.extendInfo[key]?.trim(), 'English fallback')
  }

  const resources = build.mac.extraResources.find((resource: { filter: string[] }) =>
    resource.filter.includes('*.lproj/InfoPlist.strings'),
  )
  t.is(resources.to, '.')
  const resourceRoot = new URL(`${resources.from}/`, manifestUrl)
  const localeDirectories = SUPPORTED_LOCALE_CODES.filter((locale) => !locale.startsWith('en-')).map(
    (locale) => `${locale === 'zh-CN' ? 'zh-Hans' : locale}.lproj`,
  )
  t.deepEqual((await readdir(resourceRoot)).sort(), localeDirectories.sort())

  for (const directory of localeDirectories) {
    const source = await readFile(new URL(`${directory}/InfoPlist.strings`, resourceRoot), 'utf8')
    const strings = new Map(
      Array.from(source.matchAll(/^"(\w+)" = "([^"\r\n]+)";$/gm), ([, key, value]) => [key, value]),
    )
    t.deepEqual([...strings.keys()].sort(), [...permissionKeys].sort(), directory)
    for (const key of permissionKeys) {
      t.true(strings.get(key)?.includes('Standard Red Notes'), `${directory}/${key}`)
      t.not(strings.get(key), build.mac.extendInfo[key], `${directory}/${key}`)
    }
  }
})

test('localises updater notifications and both backup states without changing the date value', (t) => {
  const date = new Date('2026-01-02T03:04:05.000Z')
  const fr = stringsForLocale('fr-CA')
  const pt = stringsForLocale('pt-PT')
  t.is(fr.updates.updateReady.installLater, 'Installer plus tard')
  t.is(fr.updates.updateReady.quitAndInstall, 'Quitter et installer')
  t.is(fr.updates.downloadNotification.title, 'Mise à jour prête')
  t.true(fr.updates.finishedChecking.error('Echec $&').endsWith('Echec $&'))
  t.true(pt.updates.updateReady.noRecentBackupDetail(null).endsWith('A pasta de cópias de segurança está vazia.'))
  t.true(pt.updates.updateReady.noRecentBackupDetail(date.getTime()).includes(date.toLocaleString('pt-PT')))
  t.is(stringsForLocale('ko').updates.finishedChecking.acknowledge, '확인')
  t.is(stringsForLocale('fi-FI').updates.updateReady.installLater, 'Install Later')
})
