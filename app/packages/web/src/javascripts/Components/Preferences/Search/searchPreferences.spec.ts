import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { PREFERENCES_SEARCH_LABEL_KEYS } from './PreferencesSearchIndex'
import { searchPreferences, SearchablePane } from './searchPreferences'

const PANES: SearchablePane[] = [
  { id: 'whats-new', label: "What's New" },
  { id: 'account', label: 'Account' },
  { id: 'general', label: 'General' },
  { id: 'security', label: 'Security' },
  { id: 'backups', label: 'Backups' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'help-feedback', label: 'Documentation' },
]

const ids = (query: string): string[] => searchPreferences(query, PANES).map((result) => result.id)

describe('searchPreferences', () => {
  it('returns an empty list for an empty or whitespace query', () => {
    expect(searchPreferences('', PANES)).toEqual([])
    expect(searchPreferences('   ', PANES)).toEqual([])
  })

  it('matches a pane by its exact title (case-insensitive)', () => {
    const results = searchPreferences('security', PANES)
    expect(results[0].id).toBe('security')
    expect(results[0].matchedKeyword).toBeUndefined()
  })

  it('matches a pane by a partial title substring', () => {
    expect(ids('appear')).toContain('appearance')
  })

  it('matches a pane via a keyword and surfaces the matched keyword', () => {
    const results = searchPreferences('2fa', PANES)
    expect(results[0].id).toBe('security')
    expect(results[0].matchedKeyword).toBe('2fa')
  })

  it('finds appearance settings when searching for "dark mode"', () => {
    const results = searchPreferences('dark mode', PANES)
    expect(results[0].id).toBe('appearance')
    expect(results[0].matchedKeyword).toBe('dark mode')
  })

  it('routes "theme" and "font" to the appearance pane', () => {
    expect(ids('theme')).toContain('appearance')
    expect(ids('font')).toContain('appearance')
  })

  it('finds a translated setting and displays the translated section name', () => {
    const panes: SearchablePane[] = [{ id: 'appearance', label: 'Aspeto', localizedKeywords: ['Capas das notas'] }]
    expect(searchPreferences('capas', panes)[0]).toMatchObject({
      id: 'appearance',
      matchedKeyword: 'Capas das notas',
    })
    expect(searchPreferences('cover image', panes)[0]?.id).toBe('appearance')
  })

  it('finds settings by their translated section headings with the selected language’s case rules', async () => {
    initializeI18n()
    await changeLanguage('tr')
    try {
      const t = i18n.getFixedT('tr', 'settings')
      const general: SearchablePane = {
        id: 'general',
        label: t('preferences:general'),
        localizedKeywords: PREFERENCES_SEARCH_LABEL_KEYS.general?.map((key) => t(key)),
      }
      const title = 'Kontrol listesindeki yinelenen görevler'
      expect(searchPreferences(title.toLocaleUpperCase('tr'), [general], 'tr')[0]).toMatchObject({
        id: 'general',
        matchedKeyword: title,
      })
      expect(searchPreferences('BACKFILL', [general], 'tr')[0]).toMatchObject({
        id: 'general',
        matchedKeyword: undefined,
      })
    } finally {
      await changeLanguage('en-US')
    }
  })

  it.each(['Moments', 'photo journal', 'camera', 'hourly photos', 'automatic photo capture'])(
    'finds Moments in General by %s',
    (query) => {
      expect(ids(query)[0]).toBe('general')
    },
  )

  it('finds the trash alert heading in General in both bundled languages', () => {
    initializeI18n()
    for (const [locale, title] of [['en-US', 'Trash alerts'], ['pt-PT', 'Alertas do lixo']]) {
      const t = i18n.getFixedT(locale, 'settings')
      const localizedKeywords = PREFERENCES_SEARCH_LABEL_KEYS.general?.map((key) => t(key))
      expect(localizedKeywords).toContain(title)
      expect(searchPreferences(title, [{ id: 'general', label: 'General', localizedKeywords }])[0]?.id).toBe('general')
    }
  })

  it('finds the translated Moments heading and capture action', () => {
    initializeI18n()
    const t = i18n.getFixedT('pt-PT', 'settings')
    const general: SearchablePane = {
      id: 'general',
      label: t('preferences:general'),
      localizedKeywords: PREFERENCES_SEARCH_LABEL_KEYS.general?.map((key) => t(key)),
    }
    for (const phrase of ['Diário fotográfico', 'Captar este momento']) {
      expect(searchPreferences(phrase, [general], 'pt-PT')[0]?.matchedKeyword).toContain(phrase)
    }
  })

  it('routes "passcode" and "encryption" to the security pane', () => {
    expect(ids('passcode')).toContain('security')
    expect(ids('encryption')).toContain('security')
  })

  it('routes "export" to the backups pane', () => {
    expect(ids('export')).toContain('backups')
  })

  it('ranks a title match above a looser keyword match', () => {
    // "account" is the exact title of the Account pane, and also (as "subscription"
    // -> no) — ensure the exact-title pane is ranked first.
    const results = searchPreferences('account', PANES)
    expect(results[0].id).toBe('account')
  })

  it('ranks exact title equality above prefix matches', () => {
    const results = searchPreferences('general', PANES)
    expect(results[0].id).toBe('general')
  })

  it('returns no results for a query that matches nothing', () => {
    expect(searchPreferences('zzzzxxyy', PANES)).toEqual([])
  })

  it('supports fuzzy subsequence matching', () => {
    // "scrty" is a subsequence of "security".
    expect(ids('scrty')).toContain('security')
  })

  it('produces results sorted by descending score', () => {
    const results = searchPreferences('back', PANES)
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score)
    }
  })

  it('only includes panes that are present in the provided list', () => {
    const limited: SearchablePane[] = [{ id: 'account', label: 'Account' }]
    // "theme" only maps to appearance, which is not in the limited list.
    expect(searchPreferences('theme', limited)).toEqual([])
  })

  /**
   * Standard Red Notes (t111): the six settings added by that task are only as
   * real as they are findable. Each control below exists on exactly one
   * Preferences pane, and a user who remembers the feature but not the pane has
   * the search box and nothing else — so a missing keyword is a missing setting.
   *
   * These cases are deliberately written as the words a person would TYPE, not as
   * the setting's own title: the title is already matched through the pane label
   * and the section copy, so testing the title would prove nothing about the
   * index.
   */
  describe('t111 settings are findable by the words a user would type', () => {
    const findsAppearance = (query: string) => {
      const results = searchPreferences(query, PANES)
      expect(results.length).toBeGreaterThan(0)
      expect(results[0].id).toBe('appearance')
    }

    const findsGeneral = (query: string) => {
      const results = searchPreferences(query, PANES)
      expect(results.length).toBeGreaterThan(0)
      expect(results[0].id).toBe('general')
    }

    it('routes note-cover terms to Appearance (its only home)', () => {
      // Covers have no surface outside Preferences at all while the gate is off,
      // so these are the ONLY route to the setting.
      findsAppearance('cover')
      findsAppearance('covers')
      findsAppearance('banner')
      findsAppearance('cover image')
      findsAppearance('header image')
      findsAppearance('hidden cover')
    })

    it('routes mini-sidebar terms to Appearance', () => {
      findsAppearance('sidebar')
      findsAppearance('mini')
      findsAppearance('icon rail')
      findsAppearance('narrow')
      findsAppearance('compact')
      findsAppearance('tags panel')
    })

    it('routes heading/todo-outline terms to General', () => {
      findsGeneral('todo')
      findsGeneral('heading')
      findsGeneral('heading sublevels')
      findsGeneral('outline')
      findsGeneral('indent')
      findsGeneral('heading descriptions')
    })

    it('routes recurring-checklist terms to General', () => {
      findsGeneral('recurring')
      findsGeneral('recurrence')
      findsGeneral('repeat')
      findsGeneral('monthly')
      findsGeneral('backfill')
      findsGeneral('missed occurrences')
      findsGeneral('checklist')
      findsGeneral('occurrence cap')
    })

    it('surfaces the matched keyword so the result can say which section to open', () => {
      // Without this the result row would read just "Appearance", which is the
      // same thing the unfiltered menu already said.
      expect(searchPreferences('banner', PANES)[0].matchedKeyword).toBe('banner')
      expect(searchPreferences('backfill', PANES)[0].matchedKeyword).toBe('backfill')
    })
  })

  it('routes invite/referral terms to the self-serve Invite pane', () => {
    // The Invite pane is only registered when self-serve is enabled, so it is
    // only searchable when it is in the provided (visible) menu.
    const withInvite: SearchablePane[] = [...PANES, { id: 'invite', label: 'Invite friends' }]
    expect(searchPreferences('referral', withInvite)[0].id).toBe('invite')
    expect(searchPreferences('invite link', withInvite)[0].id).toBe('invite')
    // Absent from the menu (self-serve disabled) → not matchable.
    expect(searchPreferences('referral', PANES)).toEqual([])
  })
})
