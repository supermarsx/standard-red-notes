/**
 * Tests for the i18n foundation: fallback to English, real translations in
 * pt-PT and other locales, and that every supported locale exposes the full
 * core namespace surface.
 */
import i18next from 'i18next'
import { buildI18nResources, LOCALE_RESOURCES, NAMESPACES } from './Resources'
import en from './Resources/en'
import { SUPPORTED_LOCALES, detectInterfaceLanguage, getLocaleDescriptor, getLocaleDirection } from './Locales'
import { readDeviceLanguageChoice, resolveInterfaceLanguage, setDeviceLanguageChoice } from './i18n'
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

  it('uses the regional spelling for research cancellation', async () => {
    const instance = await createInstance()
    const key = 'editor:assistantResearchErrorCancelledOrAccount'
    expect(instance.t(key, { lng: 'en-US' })).toContain('canceled')
    expect(instance.t(key, { lng: 'en-GB' })).toContain('cancelled')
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
          for (const key of Object.keys(bundle ?? {})) {
            if (!englishHasKeyOrPluralBase(messages, key)) failures.push(`${code}/${namespace}/${key} (unknown key)`)
          }
        }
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

  it('marks Arabic as right-to-left and others as left-to-right', () => {
    expect(getLocaleDirection('ar')).toBe('rtl')
    expect(getLocaleDirection('en')).toBe('ltr')
    expect(getLocaleDirection('pt-PT')).toBe('ltr')
    expect(getLocaleDescriptor('ar').nativeName).toBe('العربية')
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
