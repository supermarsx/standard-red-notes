/**
 * Tests for the i18n foundation: fallback to English, real translations in
 * pt-PT and other locales, and that every supported locale exposes the full
 * core namespace surface.
 */
import i18next from 'i18next'
import { translateTooltip } from '@/Components/StyledTooltip/translateTooltip'
import { buildI18nResources, LOCALE_RESOURCES, NAMESPACES } from './Resources'
import en from './Resources/en'
import { collabSessionSetupReasons } from './Resources/en/collabSession'
import errorPages from './Resources/errorPages.json'
import browserMetadata from './Resources/browserMetadata.json'
import { SUPPORTED_LOCALES, detectInterfaceLanguage, getLocaleDescriptor, getLocaleDirection } from './Locales'
import {
  applyDocumentLanguage,
  browserLanguages,
  readDeviceLanguageChoice,
  resolveInterfaceLanguage,
  setDeviceLanguageChoice,
} from './i18n'
import { loadLocaleTranslations } from './loadLocaleTranslations'

const createInstance = async () => {
  const instance = i18next.createInstance()
  await instance.init({
    resources: buildI18nResources(),
    fallbackLng: 'en',
    ns: NAMESPACES as unknown as string[],
    defaultNS: 'common',
    lng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  })
  return instance
}

describe('i18n foundation', () => {
  it('registers 17 language choices including both English regions and pt-PT', () => {
    expect(SUPPORTED_LOCALES).toHaveLength(17)
    const codes = SUPPORTED_LOCALES.map((l) => l.code)
    expect(codes).toEqual(expect.arrayContaining(['en-US', 'en-GB']))
    expect(codes).not.toContain('en')
    expect(codes).toContain('pt-PT')
  })

  it('detects regional English and treats a saved legacy English choice as US English', () => {
    expect(resolveInterfaceLanguage('auto', ['en-gb', 'en-US'])).toBe('en-GB')
    expect(resolveInterfaceLanguage('auto', ['en'])).toBe('en-US')
    expect(resolveInterfaceLanguage('en', ['en-GB'])).toBe('en-US')
    expect(resolveInterfaceLanguage('en-GB', ['en-US'])).toBe('en-GB')
  })

  it('retains the region when an automatic locale includes a script or OS suffix', () => {
    expect(detectInterfaceLanguage(['en-Latn-GB-u-hc-h23'])).toBe('en-GB')
    expect(detectInterfaceLanguage(['pt_BR_#Latn'])).toBe('pt-BR')
    expect(detectInterfaceLanguage(['pt_Latn_PT@calendar=gregorian'])).toBe('pt-PT')
    expect(detectInterfaceLanguage(['en-x-gb'])).toBe('en-US')
  })

  it('uses the language of a localised entry URL when language selection is automatic', () => {
    document.documentElement.dataset.entryLocale = 'fr'
    try {
      expect(resolveInterfaceLanguage('auto', browserLanguages())).toBe('fr')
      expect(resolveInterfaceLanguage('ja', browserLanguages())).toBe('ja')
    } finally {
      delete document.documentElement.dataset.entryLocale
    }
  })

  it('passes the resolved interface language to the native mobile shell', () => {
    const postMessage = jest.fn()
    const previousLanguage = document.documentElement.lang
    const previousDirection = document.documentElement.dir
    window.ReactNativeWebView = { postMessage }
    try {
      applyDocumentLanguage('fr')
      applyDocumentLanguage('en-GB')
      expect(postMessage.mock.calls.map(([message]) => JSON.parse(message))).toEqual([
        { messageType: 'interfaceLanguage', locale: 'fr' },
        { messageType: 'interfaceLanguage', locale: 'en-GB' },
      ])
    } finally {
      delete window.ReactNativeWebView
      document.documentElement.lang = previousLanguage
      document.documentElement.dir = previousDirection
    }
  })

  it('covers the standalone error pages in every supported locale', () => {
    expect(Object.keys(errorPages).sort()).toEqual(SUPPORTED_LOCALES.map(({ code }) => code).sort())
    const keys = Object.keys(errorPages['en-US']).sort()
    for (const copy of Object.values(errorPages)) {
      expect(Object.keys(copy).sort()).toEqual(keys)
      expect(Object.values(copy).every((message) => message.trim().length > 0)).toBe(true)
    }
  })

  it('includes recovery actions and reload notices for every locale before supplemental messages load', () => {
    const resources = buildI18nResources()
    const errorKeys = Object.keys(en.errors).filter((key) => key.startsWith('recovery'))
    const settingsKeys = Object.keys(en.settings).filter((key) => /^(staleBuild|servedBuild)/.test(key))
    const missing: string[] = []
    for (const { code } of SUPPORTED_LOCALES) {
      for (const [namespace, keys] of [
        ['errors', errorKeys],
        ['settings', settingsKeys],
      ] as const) {
        const bundle = resources[code]?.[namespace] as Record<string, string> | undefined
        for (const key of keys) {
          if (!bundle?.[key]?.trim()) {
            missing.push(`${code}/${namespace}/${key}`)
          }
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('covers browser metadata and install copy in every supported locale', () => {
    expect(Object.keys(browserMetadata).sort()).toEqual(SUPPORTED_LOCALES.map(({ code }) => code).sort())
    for (const { description, socialTitle, demoDescription, demoName, notesTitle, clipperTitle } of Object.values(
      browserMetadata,
    )) {
      expect(description.trim()).not.toBe('')
      for (const template of [socialTitle, demoDescription, demoName, notesTitle, clipperTitle]) {
        expect(template.match(/\{\{\w+\}\}/g)).toEqual(['{{appName}}'])
      }
    }
  })

  it('uses the regional spelling for research cancellation', async () => {
    const instance = await createInstance()
    const key = 'editor:assistantResearchErrorCancelledOrAccount'
    expect(instance.t(key, { lng: 'en-US' })).toContain('canceled')
    expect(instance.t(key, { lng: 'en-GB' })).toContain('cancelled')
  })

  it.each([
    ['es', 'Verde azulado', 'Lavanda', 'Aplicar la paleta «Lavanda»', 'Editar contacto'],
    ['fr', 'Bleu sarcelle', 'Lavande', 'Appliquer la palette « Lavande »', 'Modifier le contact'],
    ['ko', '청록색', '라벤더', '‘라벤더’ 색상 조합 적용', '연락처 편집'],
    ['zh-CN', '蓝绿色', '薰衣草紫', '应用「薰衣草紫」配色', '编辑联系人'],
  ])('loads translated colour and contact labels in %s', async (locale, teal, lavender, applyPalette, editContact) => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, locale)
    await instance.changeLanguage(locale)
    expect(instance.t('notes:paletteTeal')).toBe(teal)
    expect(instance.t('notes:applyPalette', { name: lavender })).toBe(applyPalette)
    expect(instance.t('sharing:editContact')).toBe(editContact)
    expect(instance.t('sharing:editContactTooltip')).toBe(editContact)
  })

  it.each([
    ['ko', 15, '이 링크는 처음 연 시점부터 15분 후에 만료됩니다.'],
    ['ru', 1, 'Срок действия ссылки истекает через 1 минуту после первого открытия.'],
    ['ru', 2, 'Срок действия ссылки истекает через 2 минуты после первого открытия.'],
    ['ru', 15, 'Срок действия ссылки истекает через 15 минут после первого открытия.'],
    ['zh-CN', 15, '此链接将在首次打开后的 15 分钟失效。'],
  ])('formats share-link expiry in %s for %i minutes', async (locale, count, expected) => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, locale)
    expect(instance.t('sharing:linkExpires', { lng: locale, count })).toBe(expected)
  })

  it('formats note measurements while retaining the grammatical form of the numeric count', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ar')
    await loadLocaleTranslations(instance, 'ru')

    const arabicCount = new Intl.NumberFormat('ar').format(12345)
    for (const key of ['wordCount', 'characterCount', 'paragraphCount', 'minuteCount'] as const) {
      expect(instance.t(`notes:${key}`, { lng: 'ar', count: 12345 })).toContain(arabicCount)
    }
    expect(instance.t('notes:wordCount', { lng: 'ru', count: 21 })).toBe('21 слово')
    expect(instance.t('notes:wordCount', { lng: 'ru', count: 22 })).toBe('22 слова')
  })

  it.each([
    ['fr', 'Temps de lecture :', 5, '5 minutes', 'Moins d’une minute'],
    ['ja', '読了時間の目安：', 2, '2分', '1分未満'],
    ['pl', 'Czas czytania:', 5, '5 minut', 'Mniej niż minuta'],
    ['ru', 'Время чтения:', 21, '21 минута', 'Меньше минуты'],
    ['uk', 'Час читання:', 22, '22 хвилини', 'Менше ніж хвилина'],
  ])('uses the reading-time label and minute forms in %s', async (locale, label, count, duration, short) => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, locale)
    const t = instance.getFixedT(locale, 'notes')
    expect(t('readTimeLabel')).toBe(label)
    expect(t('minuteCount', { count })).toBe(duration)
    expect(t('lessThanMinute')).toBe(short)
  })

  // The four original namespaces are fully translated in every locale and must
  // stay that way: exact key parity with English, no missing/extra keys.
  const CORE_NAMESPACES = ['common', 'navigation', 'account', 'preferences'] as const

  it('keeps exact parity for the core namespaces in every locale', () => {
    for (const { code } of SUPPORTED_LOCALES) {
      const resource = LOCALE_RESOURCES[code]
      expect(resource).toBeDefined()
      for (const ns of CORE_NAMESPACES) {
        expect(Object.keys(resource[ns]).sort()).toEqual(Object.keys(en[ns]).sort())
      }
    }
  })

  // CLDR plural categories. i18next appends these as `_one`/`_many`/… suffixes and
  // picks the right one at runtime per the active locale's plural rules. English only
  // uses `_one`/`_other`, but richer locales (Romance `_many`, Slavic `_few`/`_many`,
  // Arabic `_zero`/`_two`/…) legitimately declare more variants of the SAME base. The
  // type system already models this (see CldrPluralKeys in en.ts); the runtime guard
  // must match, so it checks the plural BASE rather than the exact suffixed key.
  const CLDR_PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other']

  /** `dayWithCount_many` → `dayWithCount`; undefined when there is no plural suffix. */
  const pluralBase = (key: string): string | undefined => {
    const idx = key.lastIndexOf('_')
    if (idx === -1) {
      return undefined
    }
    return CLDR_PLURAL_CATEGORIES.includes(key.slice(idx + 1)) ? key.slice(0, idx) : undefined
  }

  /** English declares the key directly, or (for a plural key) some variant of its base. */
  const englishHasKeyOrPluralBase = (enNamespace: Record<string, unknown>, key: string): boolean => {
    if (Object.prototype.hasOwnProperty.call(enNamespace, key)) {
      return true
    }
    const base = pluralBase(key)
    if (!base) {
      return false
    }
    return CLDR_PLURAL_CATEGORIES.some((category) =>
      Object.prototype.hasOwnProperty.call(enNamespace, `${base}_${category}`),
    )
  }

  it('fills every supported catalog on demand and preserves existing translations', async () => {
    const instance = await createInstance()
    const failures: string[] = []
    const tokens = (value: string) =>
      (value.match(/\{\{[^{}]+\}\}|\{(?:page|total)\}|<\/?[a-z][A-Za-z0-9]*\/?>/g) ?? []).sort().join(' ')
    const english = en as Record<string, Record<string, string>>

    await Promise.all(
      SUPPORTED_LOCALES.map(async ({ code }) => {
        const authored = LOCALE_RESOURCES[code] as Record<string, Record<string, string> | undefined>
        const pluralCategories = new Intl.PluralRules(code).resolvedOptions().pluralCategories
        const preexisting = Object.fromEntries(
          Object.entries(authored).map(([namespace, values]) => [namespace, { ...values }]),
        )
        await loadLocaleTranslations(instance, code)
        if (code !== 'en-US' && code !== 'en-GB') {
          for (const [key, source] of Object.entries(collabSessionSetupReasons)) {
            if (instance.getResource(code, 'sharing', key) === source) {
              failures.push(`${code}/sharing/${key} (English fallback)`)
            }
          }
        }
        for (const [namespace, messages] of Object.entries(english)) {
          const bundle = instance.getResourceBundle(code, namespace) as Record<string, string>
          for (const [key, source] of Object.entries(messages)) {
            const translated = bundle?.[key]
            const original = preexisting[namespace]?.[key]
            if (
              !translated?.trim() ||
              tokens(translated) !== tokens(source) ||
              (original !== undefined && translated !== original)
            ) {
              failures.push(`${code}/${namespace}/${key}`)
            }
            if (key.endsWith('_other') && messages[key.replace(/_other$/, '_one')]) {
              const base = key.slice(0, -'_other'.length)
              for (const category of pluralCategories) {
                const pluralKey = `${base}_${category}`
                if (!bundle?.[pluralKey]?.trim()) {
                  failures.push(`${code}/${namespace}/${pluralKey} (missing plural form)`)
                }
              }
            }
          }
          for (const [key, value] of Object.entries(bundle ?? {})) {
            if (!englishHasKeyOrPluralBase(messages, key)) failures.push(`${code}/${namespace}/${key} (unknown key)`)
            if (/[⁇�]/u.test(value)) failures.push(`${code}/${namespace}/${key} (corrupted text)`)
          }
        }
        const noteCopy = instance.getFixedT(code, 'notes')
        if (!noteCopy('customFormatPlaceholder').includes('YYYY-MM-DD')) {
          failures.push(`${code}/notes/customFormatPlaceholder (invalid date format example)`)
        }
        if (!/⌘\s*\+\s*⌃/u.test(noteCopy('emojiMac')))
          failures.push(`${code}/notes/emojiMac (missing shortcut symbols)`)
      }),
    )

    expect(failures).toEqual([])
  })

  it('never defines a surface-namespace key that does not exist in English (typo/extra guard)', () => {
    for (const { code } of SUPPORTED_LOCALES) {
      const resource = LOCALE_RESOURCES[code] as Record<string, Record<string, string> | undefined>
      for (const ns of Object.keys(resource)) {
        const enNamespace = (en as Record<string, Record<string, string>>)[ns]
        // Every namespace a locale provides must exist in English…
        expect(enNamespace).toBeDefined()
        // …and every key it provides must exist in the English base — allowing richer
        // CLDR plural-category variants of a base English declares (e.g. `_many`).
        for (const key of Object.keys(resource[ns] ?? {})) {
          if (!englishHasKeyOrPluralBase(enNamespace, key)) {
            throw new Error(`Locale "${code}" namespace "${ns}" defines key "${key}" absent from English`)
          }
        }
      }
    }
  })

  it('falls back to English when a key is missing in the active language', async () => {
    const instance = await createInstance()
    await instance.changeLanguage('pt-PT')
    // Force a lookup on a key only guaranteed to resolve via the en fallback by
    // temporarily asking for a namespaced key; every real key exists, so we
    // assert a known key resolves and a nonexistent key returns its own name.
    expect(instance.t('common:save')).toBe('Guardar')
    expect(instance.t('common:__does_not_exist__')).toBe('__does_not_exist__')

    // A locale that defines no override for an arbitrary missing key still
    // yields English for defined keys.
    await instance.changeLanguage('xx-unsupported')
    expect(instance.t('common:save')).toBe(en.common.save)
  })

  it('resolves real (non-English) translations in pt-PT', async () => {
    const instance = await createInstance()
    await instance.changeLanguage('pt-PT')
    expect(instance.t('common:save')).toBe('Guardar')
    expect(instance.t('navigation:files')).toBe('Ficheiros')
    expect(instance.t('account:signIn')).toBe('Iniciar sessão')
    // Must NOT equal the English source string.
    expect(instance.t('common:save')).not.toBe(en.common.save)
  })

  it('uses localized action labels and status messages from both catalog layers', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'de')
    const german = instance.getFixedT('de')
    expect(german('search:noteTypeRichText')).toBe('Formatierter Text')
    expect(german('notes:noteSettings')).toBe('Notizeinstellungen')
    await instance.changeLanguage('de')
    expect(translateTooltip('Zoom in', instance)).toBe('Vergrößern')
    expect(translateTooltip('Collapse', instance)).toBe('Einklappen')
    expect(translateTooltip('Recenter', instance)).toBe('Neu zentrieren')

    await loadLocaleTranslations(instance, 'nl')
    const dutch = instance.getFixedT('nl')
    expect(dutch('notes:trashNoteCount', { count: 2 })).toBe('2 notities in de prullenbak')
    await instance.changeLanguage('nl')
    expect(translateTooltip('Expand file preview', instance)).toBe('Bestandsvoorbeeld uitklappen')

    await loadLocaleTranslations(instance, 'ja')
    await instance.changeLanguage('ja')
    expect(instance.t('notes:editReminder')).toBe('リマインダーを編集…')
    expect(translateTooltip('Reminders', instance)).toBe('リマインダー')
    expect(translateTooltip('Exit focus (Esc)', instance)).toBe('フォーカス表示を終了 (Esc)')
    expect(translateTooltip('Resize', instance)).toBe('サイズを変更')
    expect(translateTooltip('Collapse file', instance)).toBe('ファイルを折りたたむ')
    expect(translateTooltip('Stop dictation', instance)).toBe('音声入力を停止')
    expect(translateTooltip('Auto-arrange as tree', instance)).toBe('ツリー状に自動配置')
    expect(translateTooltip('Ascending', instance)).toBe('昇順')

    await loadLocaleTranslations(instance, 'es')
    await instance.changeLanguage('es')
    expect(instance.t('settings:reminders')).toBe('Recordatorios')
    expect(translateTooltip('Go to vaults menu', instance)).toBe('Ir al menú de bóvedas')
    expect(translateTooltip('Fit to width', instance)).toBe('Ajustar al ancho')
    expect(translateTooltip('Unpin note', instance)).toBe('Desfijar nota')
    expect(translateTooltip('Close assistant', instance)).toBe('Cerrar el asistente')
    expect(translateTooltip('Set column color', instance)).toBe('Establecer el color de la columna')
    expect(translateTooltip('Zoom out (-)', instance)).toBe('Alejar (-)')

    await loadLocaleTranslations(instance, 'pl')
    await instance.changeLanguage('pl')
    expect(translateTooltip('Pick a custom bar color', instance)).toBe('Wybierz własny kolor paska')
  })

  it('distinguishes Russian registration, session, and destructive data actions', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ru')
    await instance.changeLanguage('ru')

    expect(instance.t('auth:createAccountAndSignIn')).toBe('Создать учётную запись и войти')
    expect(instance.t('auth:signOutWorkspace')).toBe('Выйти из рабочего пространства')
    expect(instance.t('auth:signOutAllWorkspaces')).toBe('Выйти из всех рабочих пространств')
    expect(instance.t('auth:deleteMyAccountForGood')).toBe('Удалить мою учётную запись навсегда')
    expect(instance.t('auth:noMergeWarning')).toContain('безвозвратно удалены')
    expect(instance.t('auth:ignoreWarning')).toBe('Проигнорировать предупреждение')
    expect(instance.t('auth:mergeLocalData', { count: 48 })).toContain('48')
  })

  it('resolves real translations in a sample of other locales', async () => {
    const instance = await createInstance()

    await instance.changeLanguage('de')
    expect(instance.t('common:save')).toBe('Speichern')

    await instance.changeLanguage('ja')
    expect(instance.t('navigation:notes')).toBe('ノート')

    await instance.changeLanguage('ar')
    expect(instance.t('account:signIn')).toBe('تسجيل الدخول')

    await instance.changeLanguage('zh-CN')
    expect(instance.t('common:delete')).toBe('删除')
  })

  it('localizes tracked-change selections, plural counts, and navigation positions', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'es')
    await instance.changeLanguage('es')
    expect(instance.t('editor:trackedChangesMergeSelected', { count: 1 })).toBe('Combinar 1 cambio seleccionado')
    expect(instance.t('editor:trackedChangesMergeSelected', { count: 3 })).toBe('Combinar 3 cambios seleccionados')
    expect(instance.t('editor:trackedChangesAmendText')).toBe('Texto de reemplazo')
    expect(instance.t('editor:trackedChangesRejectSelected')).toBe('Rechazar cambios seleccionados')

    await loadLocaleTranslations(instance, 'ru')
    await instance.changeLanguage('ru')
    expect(instance.t('editor:trackedChangesMergeSelected', { count: 2 })).toBe('Объединить 2 выбранных изменения')
    expect(instance.t('editor:trackedChangesMergeSelected', { count: 5 })).toBe('Объединить 5 выбранных изменений')

    await loadLocaleTranslations(instance, 'ja')
    await instance.changeLanguage('ja')
    expect(instance.t('editor:trackedChangesPosition', { position: 2, total: 14 })).toBe('14 件中 2 件目')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    expect(instance.t('editor:trackedChangesSelectChange', { number: 12 })).toBe(
      `تحديد التغيير ${new Intl.NumberFormat('ar').format(12)} للدمج`,
    )
  })

  it('marks Arabic as right-to-left and others as left-to-right', () => {
    expect(getLocaleDirection('ar')).toBe('rtl')
    expect(getLocaleDirection('en')).toBe('ltr')
    expect(getLocaleDirection('pt-PT')).toBe('ltr')
    expect(getLocaleDescriptor('ar').nativeName).toBe('العربية')
  })

  it('localizes batch PDF export labels and progress numbers', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'es')
    await instance.changeLanguage('es')
    expect(instance.t('editor:formBatchSpreadsheet')).toBe('Hoja de cálculo sin título')
    expect(instance.t('editor:formBatchTable', { number: 2 })).toBe('Tabla 2 de esta nota')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const format = new Intl.NumberFormat('ar')
    expect(instance.t('editor:formBatchProgress', { current: 12, total: 40 })).toBe(
      `جارٍ إنشاء ملف PDF رقم ${format.format(12)} من أصل ${format.format(40)}…`,
    )
  })

  it('formats the selected note export count in the active locale', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')

    expect(instance.t('editor:exportNotesProgress', { total: 1234 })).toBe(
      `جارٍ تصدير الملاحظات المحددة (${new Intl.NumberFormat('ar').format(1234)})…`,
    )
  })

  it('formats selection, description, and bibliography counts with the selected locale', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const numbers = new Intl.NumberFormat('ar')
    const count = 1234
    const max = 2048

    expect(instance.t('notes:selectedCount', { count })).toBe(`${numbers.format(count)} محدد`)
    expect(instance.t('files:fileDescriptionCharacterCount', { count, max })).toBe(
      `${numbers.format(count)} / ${numbers.format(max)}`,
    )
    expect(instance.t('notes:researchBibliographyCount', { count })).toBe(
      `عدد المراجع في النتائج الحالية: ${numbers.format(count)}`,
    )
  })

  it('localizes assistant chat history labels and selection counts', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'de')
    await instance.changeLanguage('de')
    expect(instance.t('editor:assistantOpenChatLimit', { count: 8 })).toBe('Bis zu 8 Chats können geöffnet bleiben')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const number = new Intl.NumberFormat('ar')
    expect(instance.t('editor:assistantRecentChats')).toBe('المحادثات الأخيرة')
    expect(instance.t('editor:assistantRestoreChatsCount', { count: 1234 })).toBe(`استعادة (${number.format(1234)})`)
    expect(instance.t('editor:assistantHistoryConfirmMove', { count: 1234, days: 30 })).toContain(
      `عدد المحادثات المحددة: ${number.format(1234)}.`,
    )
    expect(instance.t('editor:assistantHistoryConfirmMove', { count: 1234, days: 30 })).toContain(
      `خلال ${number.format(30)} يومًا`,
    )
  })

  it('announces cursor counts and the Escape shortcut in the selected language', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'tr')
    await instance.changeLanguage('tr')
    const number = new Intl.NumberFormat('tr')
    expect(instance.t('settings:localCursorStatus')).toBe('Tek imleç.')
    expect(instance.t('settings:localCursorStatusMultiple', { count: 1234 })).toBe(
      `${number.format(1234)} imleç. Tek imlece dönmek için Esc tuşuna basın.`,
    )
  })

  it('localizes the Empty Trash action and uses the right plural form for the note count', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'pl')
    await instance.changeLanguage('pl')
    const number = new Intl.NumberFormat('pl')
    expect(instance.t('notes:emptyTrash')).toBe('Opróżnij kosz')
    expect(instance.t('notes:trashNoteCount', { count: 1 })).toBe('1 notatka w koszu')
    expect(instance.t('notes:trashNoteCount', { count: 2 })).toBe('2 notatki w koszu')
    expect(instance.t('notes:trashNoteCount', { count: 1235 })).toBe(`${number.format(1235)} notatek w koszu`)
  })

  it('uses the active language to format column counts and select the correct plural forms', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ru')
    await instance.changeLanguage('ru')
    expect(instance.t('editor:layoutColumnCount', { count: 1 })).toBe('1 колонка')
    expect(instance.t('editor:layoutColumnCount', { count: 2 })).toBe('2 колонки')
    expect(instance.t('editor:layoutColumnCount', { count: 5 })).toBe('5 колонок')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    expect(instance.t('editor:layoutColumnCount', { count: 3 })).toBe(
      `عدد الأعمدة: ${new Intl.NumberFormat('ar').format(3)}`,
    )
  })

  it('formats attachment search progress, results, and page numbers for the active locale', async () => {
    const instance = await createInstance()
    expect(instance.t('files:attachmentSearchSummary', { count: 1, searched: 2 })).toBe(
      '1 match across 2 searched files',
    )

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const number = new Intl.NumberFormat('ar')
    expect(instance.t('files:attachmentSearchProgress', { completed: 12, total: 34 })).toBe(
      `جرى فحص ${number.format(12)} من أصل ${number.format(34)} ملف…`,
    )
    expect(instance.t('files:attachmentSearchSummary', { count: 3, searched: 12 })).toBe(
      `عدد النتائج: ${number.format(3)}، وعدد الملفات التي شملها البحث: ${number.format(12)}`,
    )
    expect(instance.t('files:attachmentSearchPage', { page: 12 })).toBe(`صفحة ${number.format(12)}`)

    await loadLocaleTranslations(instance, 'ko')
    await instance.changeLanguage('ko')
    expect(instance.t('files:attachmentSearchNoMatches', { searched: 12 })).toBe(
      '파일 12개를 검색했으나 결과가 없습니다.',
    )
  })

  it('formats the number of selected files in the active locale', async () => {
    const instance = await createInstance()
    expect(instance.t('files:selectedFilesCount', { count: 12345 })).toBe('12,345 selected files')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    expect(instance.t('files:selectedFilesCount', { count: 12345 })).toBe(
      `الملفات المحددة: ${new Intl.NumberFormat('ar').format(12345)}`,
    )
  })

  it('formats PDF match positions, page links, and OCR percentages in the active locale', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const digits = new Intl.NumberFormat('ar')
    expect(instance.t('files:matchOfTotal', { current: 2, total: 14 })).toBe(
      `${digits.format(2)} من ${digits.format(14)}`,
    )
    expect(instance.t('files:copyLinkToPage', { page: 14 })).toBe(`نسخ رابط إلى الصفحة ${digits.format(14)}`)

    for (const locale of ['ar', 'tr']) {
      await loadLocaleTranslations(instance, locale)
      await instance.changeLanguage(locale)
      const progress = instance.t('files:ocrProgress', { current: 2, total: 14, percent: 0.42 })
      expect(progress).toContain(new Intl.NumberFormat(locale, { style: 'percent' }).format(0.42))
    }
  })

  it('formats conflict copy counts while preserving the plural category', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    const number = new Intl.NumberFormat('ar')

    expect(instance.t('settings:conflictVersionGroup', { count: 3 })).toBe(`${number.format(3)} نسخ متعارضة`)
    expect(instance.t('settings:conflictConsolidateIdentical', { count: 1234 })).toBe(
      `نقل ${number.format(1234)} نسخة متطابقة إلى المهملات`,
    )
  })

  it('describes skipped workspace tabs using the active locale’s plurals and digits', async () => {
    const instance = await createInstance()
    await loadLocaleTranslations(instance, 'ru')
    await instance.changeLanguage('ru')
    expect(instance.t('editor:workspaceSkipped', { count: 1 })).toBe(
      'Рабочее пространство открыто. Пропущена 1 недоступная вкладка.',
    )
    expect(instance.t('editor:workspaceSkipped', { count: 2 })).toBe(
      'Рабочее пространство открыто. Пропущено 2 недоступные вкладки.',
    )
    expect(instance.t('editor:workspaceSkipped', { count: 5 })).toBe(
      'Рабочее пространство открыто. Пропущено 5 недоступных вкладок.',
    )
    expect(instance.t('editor:workspaceTabReopenFailed')).toBe('Не удалось снова открыть вкладку.')

    await loadLocaleTranslations(instance, 'ar')
    await instance.changeLanguage('ar')
    expect(instance.t('editor:workspaceSkipped', { count: 12 })).toBe(
      `تم فتح مساحة العمل. عدد علامات التبويب غير المتاحة التي تم تخطيها: ${new Intl.NumberFormat('ar').format(12)}.`,
    )
  })

  it('resolves descriptors for region variants via the primary subtag', () => {
    // e.g. pt-AO is not registered; it should fall back to a pt-* descriptor.
    expect(getLocaleDescriptor('pt-AO').code.startsWith('pt')).toBe(true)
    // Unknown languages fall back to English.
    expect(getLocaleDescriptor('zz').code).toBe('en-US')
  })

  it('selects European Portuguese from a browser priority list and preserves explicit choices', () => {
    const languages = ['xx-ZZ', 'pt-pt', 'en-US']
    expect(detectInterfaceLanguage(languages)).toBe('pt-PT')
    expect(resolveInterfaceLanguage('auto', languages)).toBe('pt-PT')
    expect(resolveInterfaceLanguage('pt-BR', languages)).toBe('pt-BR')
    expect(resolveInterfaceLanguage('auto', ['xx-ZZ'])).toBe('en-US')
  })

  it('contains European Portuguese for every English resource key and preserves interpolated values', () => {
    const resources = buildI18nResources()
    const pt = resources['pt-PT']
    const variables = (text: string) => [...text.matchAll(/{{\s*([^}\s,]+)[^}]*}}/g)].map((value) => value[1]).sort()

    for (const namespace of NAMESPACES) {
      for (const [key, english] of Object.entries(resources.en[namespace] as Record<string, string>)) {
        const translation = (pt[namespace] as Record<string, string> | undefined)?.[key]
        expect({ key: `${namespace}:${key}`, present: !!translation }).toEqual({
          key: `${namespace}:${key}`,
          present: true,
        })
        expect(variables(translation ?? '')).toEqual(variables(english))
      }
    }
  })

  it('clears the device override when automatic detection is restored', () => {
    setDeviceLanguageChoice('pt-PT')
    expect(readDeviceLanguageChoice()).toBe('pt-PT')
    setDeviceLanguageChoice('auto')
    expect(readDeviceLanguageChoice()).toBe('auto')
  })
})
