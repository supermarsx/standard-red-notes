import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'

import {
  DEFAULT_EMAIL_CONFIRMATION_BODY,
  DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  ServerSettingsResolver,
} from './ServerSettingsResolver'
import { ServerSettingsStore } from './ServerSettingsStore'

/** Registration email-confirmation defaults, spread into expectations (DRY). */
const confirmationDefaults = {
  emailConfirmationEnabled: false,
  emailConfirmationGating: 'block_signin' as const,
  emailConfirmationSubject: DEFAULT_EMAIL_CONFIRMATION_SUBJECT,
  emailConfirmationBody: DEFAULT_EMAIL_CONFIRMATION_BODY,
  emailConfirmationBaseUrl: '',
}

/** Signup-cap defaults (unlimited caps, 24h windows), spread into expectations. */
const signupCapDefaults = {
  signupsPerIpMax: 0,
  signupsPerIpWindowHours: 24,
  signupsPerWeekMax: 0,
  signupsPerDeviceMax: 0,
  signupsPerDeviceWindowHours: 24,
}

/**
 * Invite-URL signup control + extended-capability defaults (all OFF/unlimited/open),
 * spread into the full resolveRegistrationConfig() expectations.
 */
const signupControlDefaults = {
  inviteOnly: false,
  approvalRequired: false,
  maxTotalAccounts: 0,
  signupsOpenAt: null,
  signupsCloseAt: null,
  invitesPerUser: 0,
}

describe('ServerSettingsStore + ServerSettingsResolver', () => {
  let dir: string
  let filePath: string

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'srn-server-settings-'))
    filePath = path.join(dir, 'server-settings.json')
  })

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  const makeResolver = (envBaseline = {}) =>
    new ServerSettingsResolver(new ServerSettingsStore(filePath), {
      assistant: {},
      ...envBaseline,
    })

  it('persists editor policy and clears one override without changing the other', async () => {
    const resolver = makeResolver()
    expect(await resolver.resolveEditorPolicy()).toEqual({})
    await resolver.applyPatch({
      editor: {
        hideSingleTab: false,
        allowRecurringSubtasks: false,
        localMultiCursorEnabled: false,
        interfaceLanguage: 'pt-PT',
      },
    })
    expect(await makeResolver().resolveEditorPolicy()).toEqual({
      hideSingleTab: false,
      allowRecurringSubtasks: false,
      localMultiCursorEnabled: false,
      interfaceLanguage: 'pt-PT',
    })
    await resolver.applyPatch({ editor: { hideSingleTab: null } })
    expect(await makeResolver().resolveEditorPolicy()).toEqual({
      allowRecurringSubtasks: false,
      localMultiCursorEnabled: false,
      interfaceLanguage: 'pt-PT',
    })
    await resolver.applyPatch({ editor: { interfaceLanguage: null, localMultiCursorEnabled: null } })
    expect(await makeResolver().resolveEditorPolicy()).toEqual({ allowRecurringSubtasks: false })
  })

  it.each(['en', 'en-US', 'en-GB'])('persists the %s interface language policy', async (interfaceLanguage) => {
    await makeResolver().applyPatch({ editor: { interfaceLanguage } })
    expect(await makeResolver().resolveEditorPolicy()).toEqual({ interfaceLanguage })
  })

  it('persists all websocket traffic controls, publishes their sources, and clears back to env/defaults', async () => {
    const store = new ServerSettingsStore(filePath)
    const resolver = makeResolver()
    expect(await resolver.resolveWebSocketTrafficConfig()).toMatchObject({ frameCapacity: 1024, maxQueuedFrames: 64 })
    const settings = {
      frameCapacity: 2048,
      frameRefillPerSecond: 512,
      byteCapacity: 67108864,
      byteRefillPerSecond: 16777216,
      maxQueuedFrames: 128,
      maxQueuedBytes: 33554432,
    }
    await store.update({ security: { websocketTraffic: settings } })
    expect(await resolver.resolveWebSocketTrafficConfig()).toEqual(settings)
    expect((await resolver.view()).settings.security.websocketTraffic).toEqual(settings)
    expect((await resolver.view()).sources['security.websocketTraffic.frameCapacity']).toBe('persisted')
    await store.update({ security: { websocketTraffic: { frameCapacity: null } } })
    expect((await resolver.resolveWebSocketTrafficConfig()).frameCapacity).toBe(1024)
    expect((await resolver.resolveWebSocketTrafficConfig()).maxQueuedFrames).toBe(128)
    await expect(store.update({ security: { websocketTraffic: { maxQueuedBytes: 0 } } })).rejects.toThrow()
  })

  it('round trips explicit context windows and rejects corrupt persisted limits', async () => {
    const store = new ServerSettingsStore(filePath)
    const profile = {
      id: 'context',
      name: 'Context',
      provider: 'openai-compatible' as const,
      enabled: true,
      model: 'm',
      contextWindowTokens: 128000,
    }
    await store.update({ ai: { profiles: [profile] } })
    expect((await store.read()).ai?.profiles?.[0].contextWindowTokens).toBe(128000)
    await fs.writeFile(filePath, JSON.stringify({ ai: { profiles: [{ ...profile, contextWindowTokens: -1 }] } }))
    await expect(store.read()).rejects.toThrow()
  })

  it('applies live internet lockdown, reset, and refuses an unreadable policy', async () => {
    const store = new ServerSettingsStore(filePath)
    const resolver = makeResolver()
    expect(await resolver.resolveAssistantInternetAccessEnabled()).toBe(true)
    await store.update({ ai: { internetAccessEnabled: false } })
    expect(await resolver.resolveAssistantInternetAccessEnabled()).toBe(false)
    expect((await resolver.view()).settings.ai.internetAccessEnabled).toBe(false)
    await store.update({ ai: { internetAccessEnabled: null } })
    expect(await resolver.resolveAssistantInternetAccessEnabled()).toBe(true)
    await fs.writeFile(filePath, '{broken')
    await expect(resolver.resolveAssistantInternetAccessEnabled()).rejects.toThrow()
  })

  describe('store', () => {
    it('keeps revision env defaults, persists overrides, and clears individual account fields', async () => {
      const user = '00000000-0000-4000-8000-000000000001'
      const store = new ServerSettingsStore(filePath)
      const resolver = makeResolver()
      expect((await resolver.view()).settings.revisions).toMatchObject({ retentionDays: 900, maxCountPerItem: 200 })
      await store.update({ revisions: { maxCountPerItem: 40, users: { [user]: { maxCount: 50, maxBytes: 1000 } } } })
      await store.update({ revisions: { maxCountPerItem: null, users: { [user]: { maxBytes: null } } } })
      expect((await resolver.view()).settings.revisions).toMatchObject({
        maxCountPerItem: 200,
        users: { [user]: { maxCount: 50 } },
      })
      await store.update({ revisions: { users: { [user]: null } } })
      expect((await store.read()).revisions).toBeUndefined()
    })
    it('reads an empty document when the file does not exist yet', async () => {
      expect(await new ServerSettingsStore(filePath).read()).toEqual({})
    })

    it('persists values, clears them on null, and prunes empty sections', async () => {
      const store = new ServerSettingsStore(filePath)

      await store.update({
        ai: { anthropicApiKey: 'sk-test', dailyRequestLimit: 5 },
        updateCheck: { url: 'https://u.example.com' },
      })
      expect(await store.read()).toEqual({
        ai: { anthropicApiKey: 'sk-test', dailyRequestLimit: 5 },
        updateCheck: { url: 'https://u.example.com' },
      })

      // undefined leaves untouched; null clears; pruned when the section empties.
      await store.update({ ai: { anthropicApiKey: null }, updateCheck: { url: null } })
      expect(await store.read()).toEqual({ ai: { dailyRequestLimit: 5 } })

      await store.update({ ai: { dailyRequestLimit: null } })
      expect(await store.read()).toEqual({})
    })

    it('preserves a write-only SMTP password across partial patches and clears it only explicitly', async () => {
      const store = new ServerSettingsStore(filePath)
      await store.update({
        emailDelivery: {
          host: 'smtp.example.com',
          port: 587,
          username: 'mailer',
          password: 'saved-secret',
          from: 'notes@example.com',
          tlsMode: 'starttls',
        },
      })

      await store.update({ emailDelivery: { host: 'smtp2.example.com' } })
      expect((await store.read()).emailDelivery).toEqual({
        host: 'smtp2.example.com',
        port: 587,
        username: 'mailer',
        password: 'saved-secret',
        from: 'notes@example.com',
        tlsMode: 'starttls',
      })

      await store.update({ emailDelivery: { password: null } })
      expect((await store.read()).emailDelivery).not.toHaveProperty('password')
    })
  })

  describe('email delivery', () => {
    const environment = {
      host: 'env.smtp.example.com',
      port: 587,
      username: 'env-user',
      password: 'env-secret',
      from: 'env-notes@example.com',
      tlsMode: 'starttls' as const,
    }

    it('resolves persisted fields over environment fields and returns to env on explicit clear', async () => {
      const resolver = makeResolver({ emailDelivery: environment })
      expect(await resolver.resolveEmailDeliveryConfig()).toEqual(environment)

      await resolver.applyPatch({
        emailDelivery: {
          host: '127.0.0.1',
          port: 2525,
          username: 'saved-user',
          password: 'saved-secret',
          from: 'saved-notes@example.com',
          tlsMode: 'insecure',
        },
      })
      expect(await resolver.resolveEmailDeliveryConfig()).toEqual({
        host: '127.0.0.1',
        port: 2525,
        username: 'saved-user',
        password: 'saved-secret',
        from: 'saved-notes@example.com',
        tlsMode: 'insecure',
      })

      await resolver.applyPatch({ emailDelivery: { host: null, password: null } })
      expect(await resolver.resolveEmailDeliveryConfig()).toMatchObject({
        host: environment.host,
        password: environment.password,
      })
    })

    it('masks the password while reporting configuration and per-field sources', async () => {
      const resolver = makeResolver({ emailDelivery: environment })
      await resolver.applyPatch({ emailDelivery: { password: 'persisted-secret', from: 'saved@example.com' } })

      const view = await resolver.view()
      expect(JSON.stringify(view)).not.toContain('persisted-secret')
      expect(JSON.stringify(view)).not.toContain('env-secret')
      expect(view.settings.emailDelivery).toMatchObject({
        host: environment.host,
        username: environment.username,
        passwordConfigured: true,
        from: 'saved@example.com',
        tlsMode: 'starttls',
        configured: true,
      })
      expect(view.sources).toMatchObject({
        'emailDelivery.host': 'env',
        'emailDelivery.password': 'persisted',
        'emailDelivery.from': 'persisted',
        'emailDelivery.tlsMode': 'env',
      })
    })

    it('validates effective credential pairing and restricts insecure SMTP to literal private relays', async () => {
      const resolver = makeResolver()
      await expect(
        resolver.validateEmailDeliveryPatch({
          host: 'smtp.example.com',
          from: 'notes@example.com',
          username: 'unpaired-user',
        }),
      ).resolves.toContain('configured together')
      await expect(
        resolver.validateEmailDeliveryPatch({
          host: 'mail-relay',
          from: 'notes@example.com',
          tlsMode: 'insecure',
        }),
      ).resolves.toContain('loopback or private')
      await expect(
        resolver.validateEmailDeliveryPatch({
          host: '192.168.10.20',
          from: 'notes@example.com',
          tlsMode: 'insecure',
        }),
      ).resolves.toBeUndefined()
    })
  })

  describe('registration policy', () => {
    it('defaults to CORE_USER / off / [] when nothing is persisted or in env', async () => {
      const resolver = makeResolver()

      expect(await resolver.resolveRegistrationConfig()).toEqual({
        defaultRole: 'CORE_USER',
        domainMode: 'off',
        domainList: [],
        ...confirmationDefaults,
        ...signupCapDefaults,
        ...signupControlDefaults,
      })
    })

    it('falls back to the env baseline, normalizing the domain list', async () => {
      const resolver = makeResolver({
        registrationDefaultRole: 'PRO_USER',
        registrationDomainMode: 'allowlist',
        registrationDomains: ['Env.com', 'env.com', '@other.com'],
      })

      expect(await resolver.resolveRegistrationConfig()).toEqual({
        defaultRole: 'PRO_USER',
        domainMode: 'allowlist',
        domainList: ['env.com', 'other.com'],
        ...confirmationDefaults,
        ...signupCapDefaults,
        ...signupControlDefaults,
      })
    })

    it('lets valid persisted values win and rejects an invalid persisted role', async () => {
      await new ServerSettingsStore(filePath).update({
        registration: { defaultRole: 'VAULTS_USER', domainMode: 'blocklist', domainList: ['persisted.com'] },
      })
      const resolver = makeResolver({ registrationDefaultRole: 'PRO_USER', registrationDomainMode: 'allowlist' })

      expect(await resolver.resolveRegistrationConfig()).toEqual({
        defaultRole: 'VAULTS_USER',
        domainMode: 'blocklist',
        domainList: ['persisted.com'],
        ...confirmationDefaults,
        ...signupCapDefaults,
        ...signupControlDefaults,
      })

      // The invalid document is rejected wholesale, so the valid env baseline wins.
      await fs.writeFile(filePath, JSON.stringify({ registration: { defaultRole: 'ADMIN_USER' } }))
      expect((await resolver.resolveRegistrationConfig()).defaultRole).toEqual('PRO_USER')
    })

    it('resolves email confirmation: persisted enable + gating win over env/default', async () => {
      await new ServerSettingsStore(filePath).update({
        registration: {
          emailConfirmationEnabled: true,
          emailConfirmationGating: 'warn',
          emailConfirmationBaseUrl: 'https://notes.example.com',
        },
      })
      const resolver = makeResolver()
      const config = await resolver.resolveRegistrationConfig()

      expect(config.emailConfirmationEnabled).toBe(true)
      expect(config.emailConfirmationGating).toBe('warn')
      expect(config.emailConfirmationBaseUrl).toBe('https://notes.example.com')
      // Untouched templates fall through to the defaults.
      expect(config.emailConfirmationSubject).toBe(DEFAULT_EMAIL_CONFIRMATION_SUBJECT)
    })

    it('reports the registration source map and assignable roles in the view', async () => {
      await new ServerSettingsStore(filePath).update({ registration: { domainMode: 'allowlist' } })
      const resolver = makeResolver({ registrationDefaultRole: 'PRO_USER' })
      const view = await resolver.view()

      expect(view.settings.registration.assignableRoles).toEqual(['CORE_USER', 'PRO_USER', 'VAULTS_USER'])
      expect(view.sources['registration.domainMode']).toEqual('persisted')
      expect(view.sources['registration.defaultRole']).toEqual('env')
      expect(view.sources['registration.domainList']).toEqual('default')
    })
  })

  describe('signup caps (registration.signupsPer*)', () => {
    it('defaults to unlimited caps with 24h windows when nothing is persisted or in env', async () => {
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.signupsPerIpMax).toBe(0)
      expect(config.signupsPerIpWindowHours).toBe(24)
      expect(config.signupsPerWeekMax).toBe(0)
      expect(config.signupsPerDeviceMax).toBe(0)
      expect(config.signupsPerDeviceWindowHours).toBe(24)
    })

    it('falls back to the env baseline', async () => {
      const config = await makeResolver({
        registrationSignupsPerIpMax: 5,
        registrationSignupsPerIpWindowHours: 12,
        registrationSignupsPerWeekMax: 100,
        registrationSignupsPerDeviceMax: 3,
        registrationSignupsPerDeviceWindowHours: 48,
      }).resolveRegistrationConfig()

      expect(config).toMatchObject({
        signupsPerIpMax: 5,
        signupsPerIpWindowHours: 12,
        signupsPerWeekMax: 100,
        signupsPerDeviceMax: 3,
        signupsPerDeviceWindowHours: 48,
      })
    })

    it('lets persisted admin values WIN over env', async () => {
      await new ServerSettingsStore(filePath).update({
        registration: { signupsPerIpMax: 7, signupsPerWeekMax: 250 },
      })
      const config = await makeResolver({
        registrationSignupsPerIpMax: 5,
        registrationSignupsPerWeekMax: 100,
      }).resolveRegistrationConfig()

      expect(config.signupsPerIpMax).toBe(7)
      expect(config.signupsPerWeekMax).toBe(250)
    })

    it('rejects out-of-range persisted values as corrupt and falls back safely', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({
          registration: { signupsPerIpWindowHours: 9999, signupsPerDeviceWindowHours: 0, signupsPerIpMax: -4 },
        }),
      )
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.signupsPerIpWindowHours).toBe(24)
      expect(config.signupsPerDeviceWindowHours).toBe(24)
      expect(config.signupsPerIpMax).toBe(0)
    })

    it('exposes each cap in the view source map (persisted / env / default)', async () => {
      await new ServerSettingsStore(filePath).update({ registration: { signupsPerIpMax: 9 } })
      const view = await makeResolver({ registrationSignupsPerWeekMax: 50 }).view()

      expect(view.settings.registration.signupsPerIpMax).toBe(9)
      expect(view.sources['registration.signupsPerIpMax']).toBe('persisted')
      expect(view.sources['registration.signupsPerWeekMax']).toBe('env')
      expect(view.sources['registration.signupsPerDeviceMax']).toBe('default')
      expect(view.sources['registration.signupsPerIpWindowHours']).toBe('default')
      expect(view.sources['registration.signupsPerDeviceWindowHours']).toBe('default')
    })
  })

  describe('invite-URL signup control (registration.inviteOnly / approvalRequired / maxTotalAccounts / window / invitesPerUser)', () => {
    it('defaults every knob OFF/unlimited/open when nothing is persisted or in env', async () => {
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.inviteOnly).toBe(false)
      expect(config.approvalRequired).toBe(false)
      expect(config.maxTotalAccounts).toBe(0)
      expect(config.signupsOpenAt).toBeNull()
      expect(config.signupsCloseAt).toBeNull()
      expect(config.invitesPerUser).toBe(0)
    })

    it('round-trips persisted booleans/ints and reports them as persisted in the view', async () => {
      await new ServerSettingsStore(filePath).update({
        registration: { inviteOnly: true, approvalRequired: true, maxTotalAccounts: 500, invitesPerUser: 3 },
      })
      const resolver = makeResolver({ registrationInviteOnly: false, registrationMaxTotalAccounts: 10 })
      const view = await resolver.view()

      // Persisted admin values WIN over env.
      expect(view.settings.registration.inviteOnly).toBe(true)
      expect(view.settings.registration.approvalRequired).toBe(true)
      expect(view.settings.registration.maxTotalAccounts).toBe(500)
      expect(view.settings.registration.invitesPerUser).toBe(3)
      expect(view.sources['registration.inviteOnly']).toBe('persisted')
      expect(view.sources['registration.approvalRequired']).toBe('persisted')
      expect(view.sources['registration.maxTotalAccounts']).toBe('persisted')
      expect(view.sources['registration.invitesPerUser']).toBe('persisted')
    })

    it('falls back to env then default for each knob (source map reflects the origin)', async () => {
      const view = await makeResolver({ registrationInviteOnly: true, registrationInvitesPerUser: 2 }).view()

      expect(view.settings.registration.inviteOnly).toBe(true)
      expect(view.settings.registration.invitesPerUser).toBe(2)
      expect(view.sources['registration.inviteOnly']).toBe('env')
      expect(view.sources['registration.invitesPerUser']).toBe('env')
      expect(view.sources['registration.approvalRequired']).toBe('default')
      expect(view.sources['registration.maxTotalAccounts']).toBe('default')
    })

    it('normalizes a persisted signup window to a canonical UTC ISO instant', async () => {
      await new ServerSettingsStore(filePath).update({
        registration: { signupsOpenAt: '2030-01-01T00:00:00+02:00', signupsCloseAt: '2030-12-31T23:59:59Z' },
      })
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.signupsOpenAt).toBe('2029-12-31T22:00:00.000Z')
      expect(config.signupsCloseAt).toBe('2030-12-31T23:59:59.000Z')
    })

    it('coerces an unparseable persisted window value to null so signups can never wedge shut', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({ registration: { signupsOpenAt: 'not-a-date', signupsCloseAt: '' } }),
      )
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.signupsOpenAt).toBeNull()
      expect(config.signupsCloseAt).toBeNull()
    })

    it('rejects out-of-range totals and falls back to unlimited defaults', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({ registration: { maxTotalAccounts: 9_999_999_999, invitesPerUser: -5 } }),
      )
      const config = await makeResolver().resolveRegistrationConfig()

      expect(config.maxTotalAccounts).toBe(0)
      expect(config.invitesPerUser).toBe(0)
    })

    it('clears a persisted knob on null and falls back through to the default', async () => {
      const store = new ServerSettingsStore(filePath)
      await store.update({ registration: { inviteOnly: true } })
      expect((await store.read()).registration?.inviteOnly).toBe(true)

      await store.update({ registration: { inviteOnly: null } })
      expect(await store.read()).toEqual({})
      expect((await makeResolver().resolveRegistrationConfig()).inviteOnly).toBe(false)
    })
  })

  describe('runtime log level (logging.level)', () => {
    it("defaults to 'info' when nothing is persisted or in env", async () => {
      expect(await makeResolver().resolveLoggingLevel()).toBe('info')
    })

    it('falls back to the env LOG_LEVEL baseline', async () => {
      expect(await makeResolver({ logLevel: 'debug' }).resolveLoggingLevel()).toBe('debug')
    })

    it('lets the persisted admin level WIN over env', async () => {
      await new ServerSettingsStore(filePath).update({ logging: { level: 'warn' } })
      expect(await makeResolver({ logLevel: 'debug' }).resolveLoggingLevel()).toBe('warn')
    })

    it('ignores an invalid persisted level and falls through to env then default', async () => {
      await fs.writeFile(filePath, JSON.stringify({ logging: { level: 'bogus' } }))
      expect(await makeResolver({ logLevel: 'http' }).resolveLoggingLevel()).toBe('http')

      await fs.writeFile(filePath, JSON.stringify({ logging: { level: 'also-bad' } }))
      expect(await makeResolver({ logLevel: 'nonsense' }).resolveLoggingLevel()).toBe('info')
    })

    it('clearing the persisted level (null) falls back to env', async () => {
      const store = new ServerSettingsStore(filePath)
      await store.update({ logging: { level: 'silly' } })
      await store.update({ logging: { level: null } })
      expect(await store.read()).toEqual({}) // section pruned when empty

      expect(await makeResolver({ logLevel: 'verbose' }).resolveLoggingLevel()).toBe('verbose')
    })

    it('reports the effective level + selectable set + source in the view', async () => {
      await new ServerSettingsStore(filePath).update({ logging: { level: 'error' } })
      const view = await makeResolver().view()

      expect(view.settings.logging.level).toBe('error')
      expect(view.settings.logging.levels).toEqual(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'])
      expect(view.sources['logging.level']).toBe('persisted')
    })
  })

  describe('view() no-regression: every pre-existing key still present', () => {
    it('carries all pre-existing settings sections and source keys alongside the new ones', async () => {
      const view = await makeResolver().view()

      // Pre-existing settings sections must all still be present.
      for (const section of [
        'ai',
        'updateCheck',
        'nextcloudBackups',
        'security',
        'registration',
        'emailDelivery',
        'ocr',
        'workflows',
        'plugins',
      ] as const) {
        expect(view.settings).toHaveProperty(section)
      }
      // Runtime logging remains present alongside the email-delivery overlay.
      expect(view.settings).toHaveProperty('logging')

      // A representative pre-existing source key from each section must survive
      // (dotted keys are LITERAL map keys, so assert via the key set — a dotted
      // toHaveProperty path would be read as nesting).
      const sourceKeys = Object.keys(view.sources)
      for (const key of [
        'ai.anthropicApiKey',
        'updateCheck.url',
        'nextcloudBackups.enabled',
        'security.proofOfWork.registerEnabled',
        'security.rateLimit.enabled',
        'registration.defaultRole',
        'registration.emailConfirmationEnabled',
        'emailDelivery.host',
        'ocr.serverEnabled',
        'workflows.enabled',
        'plugins.repoUrl',
      ]) {
        expect(sourceKeys).toContain(key)
      }
    })
  })

  describe('resolver precedence: persisted → env → default', () => {
    it('falls back to env values when nothing is persisted', async () => {
      const resolver = makeResolver({
        assistant: { anthropicApiKey: 'env-key', openaiBaseURL: 'https://env.openai.example.com' },
        assistantDailyRequestLimit: 10,
        updateCheckUrl: 'https://env.update.example.com',
        nextcloudBackupsEnabled: true,
      })

      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toEqual('env-key')
      expect(await resolver.resolveAssistantDailyRequestLimit()).toEqual(10)
      expect(await resolver.resolveUpdateCheckUrl()).toEqual('https://env.update.example.com')
      expect(await resolver.resolveNextcloudBackupsEnabled()).toBe(true)
    })

    it('lets persisted admin values WIN over env', async () => {
      const resolver = makeResolver({
        assistant: { anthropicApiKey: 'env-key', ollamaUrl: 'http://env-ollama:11434' },
        assistantDailyRequestLimit: 10,
        updateCheckUrl: 'https://env.update.example.com',
        nextcloudBackupsEnabled: true,
      })

      await resolver.applyPatch({
        ai: { anthropicApiKey: 'persisted-key', ollamaUrl: 'http://persisted-ollama:11434', dailyRequestLimit: 3 },
        updateCheck: { url: 'https://persisted.update.example.com' },
        nextcloudBackups: { enabled: false },
      })

      const config = await resolver.resolveAssistantConfig()
      expect(config.anthropicApiKey).toEqual('persisted-key')
      expect(config.ollamaUrl).toEqual('http://persisted-ollama:11434')
      expect(await resolver.resolveAssistantDailyRequestLimit()).toEqual(3)
      expect(await resolver.resolveUpdateCheckUrl()).toEqual('https://persisted.update.example.com')
      expect(await resolver.resolveNextcloudBackupsEnabled()).toBe(false)
    })

    it('clearing a persisted value (null) falls back to env, then to defaults', async () => {
      const resolver = makeResolver({
        assistant: { anthropicApiKey: 'env-key' },
        assistantDailyRequestLimit: 10,
      })

      await resolver.applyPatch({ ai: { anthropicApiKey: 'persisted-key', dailyRequestLimit: 3 } })
      await resolver.applyPatch({ ai: { anthropicApiKey: null, dailyRequestLimit: null } })

      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toEqual('env-key')
      expect(await resolver.resolveAssistantDailyRequestLimit()).toEqual(10)

      // No env baseline at all => hardcoded defaults.
      const bare = makeResolver()
      expect(await bare.resolveAssistantDailyRequestLimit()).toEqual(0)
      expect(await bare.resolveUpdateCheckUrl()).toBeUndefined()
      expect(await bare.resolveNextcloudBackupsEnabled()).toBe(false)
    })

    it('changes take effect on the NEXT resolve call (no restart, no caching)', async () => {
      const resolver = makeResolver({ assistant: {} })

      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toBeUndefined()
      await resolver.applyPatch({ ai: { anthropicApiKey: 'now-set' } })
      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toEqual('now-set')
    })
  })

  describe('view (the masked admin payload)', () => {
    it('NEVER returns key material — only configured booleans — and reports per-setting sources', async () => {
      const resolver = makeResolver({
        assistant: { openaiApiKey: 'env-openai-key' },
        nextcloudBackupsEnabled: false,
      })
      await resolver.applyPatch({
        ai: { anthropicApiKey: 'persisted-secret', dailyRequestLimit: 7 },
        nextcloudBackups: { enabled: true },
      })

      const view = await resolver.view()

      expect(JSON.stringify(view)).not.toContain('persisted-secret')
      expect(JSON.stringify(view)).not.toContain('env-openai-key')
      expect(view.settings.ai).toMatchObject({
        anthropicConfigured: true,
        openaiConfigured: true,
        dailyRequestLimit: 7,
      })
      expect(view.settings.nextcloudBackups).toEqual({ enabled: true })
      expect(view.sources).toMatchObject({
        'ai.anthropicApiKey': 'persisted',
        'ai.openaiApiKey': 'env',
        'ai.openaiBaseUrl': 'default',
        'ai.ollamaUrl': 'default',
        'ai.dailyRequestLimit': 'persisted',
        'updateCheck.url': 'default',
        'nextcloudBackups.enabled': 'persisted',
      })
    })

    it('degrades to the env baseline when the settings file is corrupt', async () => {
      await fs.writeFile(filePath, 'not-json{', 'utf8')
      const resolver = makeResolver({ assistant: { anthropicApiKey: 'env-key' }, nextcloudBackupsEnabled: true })

      expect((await resolver.resolveAssistantConfig()).anthropicApiKey).toEqual('env-key')
      expect((await resolver.view()).settings.nextcloudBackups.enabled).toBe(true)
    })
  })

  describe('named profiles (multiple)', () => {
    it('back-compat: maps legacy single-provider env into synthesized default profiles', async () => {
      const resolver = makeResolver({ assistant: { anthropicApiKey: 'env-key', ollamaUrl: 'http://localhost:11434' } })

      const { profiles, defaultProfileId } = await resolver.resolveAssistantProfiles()
      expect(profiles.map((p) => p.provider)).toEqual(['anthropic', 'ollama'])
      expect(defaultProfileId).toBe(profiles[0].id)

      // resolveActiveProfile selects the default when none is requested.
      expect((await resolver.resolveActiveProfile())?.provider).toBe('anthropic')
    })

    it('explicit persisted profiles win over legacy mapping and are selectable by id', async () => {
      const resolver = makeResolver({ assistant: { anthropicApiKey: 'env-key' } })
      await resolver.applyPatch({
        ai: {
          profiles: [
            { id: 'a', name: 'Claude', provider: 'anthropic', enabled: true, apiKey: 'sk-a' },
            {
              id: 'b',
              name: 'Router',
              provider: 'openai-compatible',
              baseUrl: 'https://openrouter.ai/api/v1',
              enabled: true,
              apiKey: 'sk-b',
            },
          ],
          defaultProfileId: 'b',
        },
      })

      const { profiles, defaultProfileId } = await resolver.resolveAssistantProfiles()
      expect(profiles).toHaveLength(2)
      expect(defaultProfileId).toBe('b')
      expect((await resolver.resolveActiveProfile('a'))?.name).toBe('Claude')
      expect((await resolver.resolveActiveProfile())?.id).toBe('b')
    })

    it('masks profile secrets in the view (keyConfigured only, never the key)', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({
        ai: {
          profiles: [{ id: 'a', name: 'Claude', provider: 'anthropic', enabled: true, apiKey: 'super-secret-key' }],
          defaultProfileId: 'a',
        },
      })

      const view = await resolver.view()
      expect(JSON.stringify(view)).not.toContain('super-secret-key')
      expect(view.settings.ai.profiles).toEqual([
        {
          id: 'a',
          name: 'Claude',
          provider: 'anthropic',
          backendProfileId: null,
          baseUrl: null,
          model: null,
          temperature: null,
          topP: null,
          maxOutputTokens: null,
          enabled: true,
          keyConfigured: true,
          legacyInlineCredentialIgnored: false,
        },
      ])
      expect(view.settings.ai.defaultProfileId).toBe('a')
      expect(view.sources['ai.profiles']).toBe('persisted')
    })

    it('getPersistedAiProfiles returns the raw persisted set (with keys) for key preservation', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({
        ai: { profiles: [{ id: 'a', name: 'Claude', provider: 'anthropic', enabled: true, apiKey: 'sk-a' }] },
      })
      const raw = await resolver.getPersistedAiProfiles()
      expect(raw?.[0].apiKey).toBe('sk-a')
    })

    it('surfaces a non-secret migration warning and ignores a legacy plaintext subscription credential', async () => {
      const secret = 'LEGACY_PLAINTEXT_SUBSCRIPTION_SECRET'
      await fs.writeFile(
        filePath,
        JSON.stringify({
          ai: {
            profiles: [
              {
                id: 'legacy-codex',
                name: 'Legacy Codex',
                provider: 'codex-subscription',
                enabled: true,
                apiKey: secret,
              },
            ],
            defaultProfileId: 'legacy-codex',
          },
        }),
      )
      const resolver = makeResolver()

      const view = await resolver.view()
      expect(view.settings.ai.profiles[0]).toMatchObject({
        id: 'legacy-codex',
        keyConfigured: false,
        legacyInlineCredentialIgnored: true,
      })
      expect(JSON.stringify(view)).not.toContain(secret)
      expect((await resolver.resolveActiveProfile())?.apiKey).toBeUndefined()
    })
  })

  // Standard Red Notes: decoupled backend profiles + assignments.
  describe('backend profiles + assignments', () => {
    it('back-compat: synthesizes backend profiles from embedded profiles when none are persisted', async () => {
      const resolver = makeResolver({ assistant: { anthropicApiKey: 'env-key' } })
      const backends = await resolver.resolveBackendProfiles()
      expect(backends).toHaveLength(1)
      expect(backends[0]).toMatchObject({ type: 'api-key', provider: 'anthropic' })
    })

    it('an assistant profile referencing a backend resolves with the backend credential', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({
        ai: {
          backendProfiles: [
            { id: 'be1', name: 'Anthropic', type: 'api-key', provider: 'anthropic', apiKey: 'sk-backend' },
          ],
          profiles: [
            { id: 'p1', name: 'Assistant', provider: 'openai-compatible', enabled: true, backendProfileId: 'be1' },
          ],
          defaultProfileId: 'p1',
        },
      })

      const active = await resolver.resolveActiveProfile()
      expect(active?.provider).toBe('anthropic')
      expect(active?.apiKey).toBe('sk-backend')
    })

    it('masks backend-profile secrets in the view and reports a source', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({
        ai: {
          backendProfiles: [
            { id: 'be1', name: 'A', type: 'api-key', provider: 'anthropic', apiKey: 'super-backend-secret' },
          ],
        },
      })
      const view = await resolver.view()
      expect(JSON.stringify(view)).not.toContain('super-backend-secret')
      expect(view.settings.ai.backendProfiles[0]).toMatchObject({ id: 'be1', type: 'api-key', keyConfigured: true })
      expect(view.sources['ai.backendProfiles']).toBe('persisted')
    })

    it('keeps a safely representable legacy-invalid subscription id readable and remediable but fails resolution closed', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({
          ai: {
            backendProfiles: [
              {
                id: 'legacy-sub',
                name: 'Legacy subscription',
                type: 'subscription',
                subscriptionId: 'legacy/team',
              },
            ],
            profiles: [
              {
                id: 'assistant',
                name: 'Assistant',
                provider: 'openai-compatible',
                enabled: true,
                backendProfileId: 'legacy-sub',
              },
            ],
            defaultProfileId: 'assistant',
          },
        }),
      )
      const store = new ServerSettingsStore(filePath)
      const resolver = new ServerSettingsResolver(store, { assistant: {} })

      expect((await store.read()).ai?.backendProfiles?.[0].subscriptionId).toBe('legacy/team')
      expect((await resolver.view()).settings.ai.backendProfiles[0]).toMatchObject({
        id: 'legacy-sub',
        subscriptionId: 'legacy/team',
      })
      await expect(resolver.resolveActiveProfile()).rejects.toThrow('identifier is invalid')

      await store.update({ logging: { level: 'warn' } })
      const afterUnrelatedWrite = await store.read()
      expect(afterUnrelatedWrite.logging?.level).toBe('warn')
      expect(afterUnrelatedWrite.ai?.backendProfiles?.[0].subscriptionId).toBe('legacy/team')
    })

    it('resolves the effective profile for a principal (USER > ROLE > default)', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({
        ai: {
          profiles: [
            { id: 'user-p', name: 'U', provider: 'anthropic', enabled: true, apiKey: 'a' },
            { id: 'role-p', name: 'R', provider: 'anthropic', enabled: true, apiKey: 'b' },
            { id: 'default-p', name: 'D', provider: 'anthropic', enabled: true, apiKey: 'c' },
          ],
          defaultProfileId: 'default-p',
          assignments: { users: { 'uuid-1': 'user-p' }, roles: { CORE_USER: 'role-p' } },
        },
      })

      expect(
        (await resolver.resolveActiveProfile(undefined, { userIdentifiers: ['uuid-1'], roleNames: ['CORE_USER'] }))?.id,
      ).toBe('user-p')
      expect(
        (await resolver.resolveActiveProfile(undefined, { userIdentifiers: ['uuid-x'], roleNames: ['CORE_USER'] }))?.id,
      ).toBe('role-p')
      expect(
        (await resolver.resolveActiveProfile(undefined, { userIdentifiers: ['uuid-x'], roleNames: ['PRO_USER'] }))?.id,
      ).toBe('default-p')
      // An explicit client selection still wins over the assignment default.
      expect((await resolver.resolveActiveProfile('role-p', { userIdentifiers: ['uuid-1'], roleNames: [] }))?.id).toBe(
        'role-p',
      )
    })
  })

  describe('proof-of-work (security.proofOfWork)', () => {
    it('falls back to hardcoded defaults when nothing is persisted or in env', async () => {
      const resolver = makeResolver()

      expect(await resolver.resolveProofOfWorkConfig()).toEqual({
        registerEnabled: false,
        registerDifficulty: 12,
        signInEnabled: false,
        signInMode: 'adaptive',
        signInDifficulty: 16,
        signInAdaptiveThreshold: 3,
      })
    })

    it('uses the env baseline over the defaults', async () => {
      const resolver = makeResolver({
        proofOfWorkRegisterEnabled: false,
        proofOfWorkRegisterDifficulty: 8,
        proofOfWorkSignInMode: 'always',
        proofOfWorkSignInDifficulty: 20,
        proofOfWorkSignInAdaptiveThreshold: 5,
      })

      const config = await resolver.resolveProofOfWorkConfig()
      expect(config.registerEnabled).toBe(false)
      expect(config.registerDifficulty).toBe(8)
      expect(config.signInMode).toBe('always')
      expect(config.signInDifficulty).toBe(20)
      expect(config.signInAdaptiveThreshold).toBe(5)
      // Unset env falls through to the default (disabled).
      expect(config.signInEnabled).toBe(false)
    })

    it('lets persisted admin values WIN over env', async () => {
      const resolver = makeResolver({
        proofOfWorkRegisterDifficulty: 8,
        proofOfWorkSignInMode: 'always',
      })
      await resolver.applyPatch({
        security: { proofOfWork: { registerDifficulty: 14, signInMode: 'adaptive', signInAdaptiveThreshold: 2 } },
      })

      const config = await resolver.resolveProofOfWorkConfig()
      expect(config.registerDifficulty).toBe(14)
      expect(config.signInMode).toBe('adaptive')
      expect(config.signInAdaptiveThreshold).toBe(2)
    })

    it('persists, prunes empty sections on null, and clears back to env/default', async () => {
      const store = new ServerSettingsStore(filePath)

      await store.update({ security: { proofOfWork: { registerEnabled: true, signInDifficulty: 18 } } })
      expect(await store.read()).toEqual({
        security: { proofOfWork: { registerEnabled: true, signInDifficulty: 18 } },
      })

      await store.update({ security: { proofOfWork: { registerEnabled: null } } })
      expect(await store.read()).toEqual({ security: { proofOfWork: { signInDifficulty: 18 } } })

      // Clearing the last key prunes proofOfWork AND the empty security section.
      await store.update({ security: { proofOfWork: { signInDifficulty: null } } })
      expect(await store.read()).toEqual({})
    })

    it('reports the resolved config + per-setting sources in the view', async () => {
      const resolver = makeResolver({ proofOfWorkRegisterDifficulty: 8 })
      await resolver.applyPatch({ security: { proofOfWork: { signInDifficulty: 22 } } })

      const view = await resolver.view()
      expect(view.settings.security.proofOfWork).toMatchObject({
        registerDifficulty: 8, // env
        signInDifficulty: 22, // persisted
        signInMode: 'adaptive', // default
      })
      expect(view.sources).toMatchObject({
        'security.proofOfWork.registerDifficulty': 'env',
        'security.proofOfWork.signInDifficulty': 'persisted',
        'security.proofOfWork.registerEnabled': 'default',
        'security.proofOfWork.signInMode': 'default',
      })
    })
  })

  describe('rate limit (security.rateLimit)', () => {
    it('falls back to the safe defaults that reproduce the historical behavior', async () => {
      const resolver = makeResolver()

      expect(await resolver.resolveRateLimitConfig()).toEqual({
        enabled: true,
        windowSeconds: 60,
        loginMax: 10,
        registrationMax: 5,
        userWindowSeconds: 60,
        userMax: 0,
        adaptiveEscalation: false,
      })
    })

    it('uses the env baseline over defaults, and clamps out-of-range values', async () => {
      const resolver = makeResolver({
        rateLimitEnabled: false,
        rateLimitWindowSeconds: 120,
        rateLimitLoginMax: 3,
      })

      const config = await resolver.resolveRateLimitConfig()
      expect(config.enabled).toBe(false)
      expect(config.windowSeconds).toBe(120)
      expect(config.loginMax).toBe(3)
      expect(config.registrationMax).toBe(5) // unset env -> default
    })

    it('rejects an out-of-range persisted window and falls back to the safe default', async () => {
      const resolver = makeResolver()
      await fs.writeFile(filePath, JSON.stringify({ security: { rateLimit: { windowSeconds: 99999 } } }))
      expect((await resolver.resolveRateLimitConfig()).windowSeconds).toBe(60)
    })

    it('lets persisted admin values WIN over env', async () => {
      const resolver = makeResolver({ rateLimitLoginMax: 3, rateLimitEnabled: false })
      await resolver.applyPatch({
        security: { rateLimit: { loginMax: 25, enabled: true, userMax: 30, adaptiveEscalation: true } },
      })

      const config = await resolver.resolveRateLimitConfig()
      expect(config.loginMax).toBe(25)
      expect(config.enabled).toBe(true)
      expect(config.userMax).toBe(30)
      expect(config.adaptiveEscalation).toBe(true)
    })

    it('persists, prunes on null, and clears back to env/default', async () => {
      const store = new ServerSettingsStore(filePath)

      await store.update({ security: { rateLimit: { loginMax: 20, enabled: false } } })
      expect(await store.read()).toEqual({ security: { rateLimit: { loginMax: 20, enabled: false } } })

      await store.update({ security: { rateLimit: { enabled: null } } })
      expect(await store.read()).toEqual({ security: { rateLimit: { loginMax: 20 } } })

      await store.update({ security: { rateLimit: { loginMax: null } } })
      expect(await store.read()).toEqual({})
    })

    it('reports the resolved config + sources in the view', async () => {
      const resolver = makeResolver({ rateLimitLoginMax: 8 })
      await resolver.applyPatch({ security: { rateLimit: { registrationMax: 2 } } })

      const view = await resolver.view()
      expect(view.settings.security.rateLimit).toMatchObject({
        loginMax: 8, // env
        registrationMax: 2, // persisted
        windowSeconds: 60, // default
      })
      expect(view.sources).toMatchObject({
        'security.rateLimit.loginMax': 'env',
        'security.rateLimit.registrationMax': 'persisted',
        'security.rateLimit.windowSeconds': 'default',
      })
    })
  })

  describe('ocr (server + browser)', () => {
    it('falls back to the safe defaults that reproduce the historical behavior', async () => {
      const resolver = makeResolver()

      expect(await resolver.resolveOcrConfig()).toEqual({
        serverEnabled: false,
        defaultLanguage: 'eng',
        maxPages: 50,
        maxImageBytes: 12 * 1024 * 1024,
        clientEnabled: false,
        clientDefaultLanguage: 'eng',
      })
    })

    it('uses the env baseline over defaults and ignores an invalid language code', async () => {
      const resolver = makeResolver({
        ocrServerEnabled: true,
        ocrDefaultLanguage: 'eng+deu',
        ocrMaxPages: 10,
        ocrClientEnabled: true,
        ocrClientDefaultLanguage: 'not a lang!',
      })

      const config = await resolver.resolveOcrConfig()
      expect(config.serverEnabled).toBe(true)
      expect(config.defaultLanguage).toBe('eng+deu')
      expect(config.maxPages).toBe(10)
      expect(config.clientEnabled).toBe(true)
      // A bad code falls through to the default rather than poisoning the worker.
      expect(config.clientDefaultLanguage).toBe('eng')
    })

    it('lets persisted admin values WIN over env at the exact upper bound', async () => {
      const resolver = makeResolver({ ocrServerEnabled: false, ocrMaxPages: 10 })
      await resolver.applyPatch({
        ocr: { serverEnabled: true, maxPages: 1000, defaultLanguage: 'chi_sim', clientEnabled: true },
      })

      const config = await resolver.resolveOcrConfig()
      expect(config.serverEnabled).toBe(true)
      expect(config.maxPages).toBe(1000)
      expect(config.defaultLanguage).toBe('chi_sim')
      expect(config.clientEnabled).toBe(true)
    })

    it('persists, prunes on null, and clears back to env/default', async () => {
      const store = new ServerSettingsStore(filePath)

      await store.update({ ocr: { serverEnabled: true, defaultLanguage: 'deu' } })
      expect(await store.read()).toEqual({ ocr: { serverEnabled: true, defaultLanguage: 'deu' } })

      await store.update({ ocr: { serverEnabled: null } })
      expect(await store.read()).toEqual({ ocr: { defaultLanguage: 'deu' } })

      await store.update({ ocr: { defaultLanguage: null } })
      expect(await store.read()).toEqual({})
    })

    it('reports the resolved config + per-setting sources in the view', async () => {
      const resolver = makeResolver({ ocrServerEnabled: true })
      await resolver.applyPatch({ ocr: { clientEnabled: true } })

      const view = await resolver.view()
      expect(view.settings.ocr).toMatchObject({ serverEnabled: true, clientEnabled: true, defaultLanguage: 'eng' })
      expect(view.sources).toMatchObject({
        'ocr.serverEnabled': 'env',
        'ocr.clientEnabled': 'persisted',
        'ocr.defaultLanguage': 'default',
      })
    })
  })

  describe('workflows (n8n)', () => {
    it('falls back to the safe defaults', async () => {
      const resolver = makeResolver()

      expect(await resolver.resolveWorkflowsConfig()).toEqual({
        enabled: false,
        publicUrl: null,
        legacyConfigurationPresent: false,
      })
    })

    it('uses a valid public env URL and ignores an invalid one', async () => {
      const resolver = makeResolver({
        workflowsEnabled: true,
        workflowsPublicUrl: 'https://n8n.example.test',
      })

      expect(await resolver.resolveWorkflowsConfig()).toEqual({
        enabled: true,
        publicUrl: 'https://n8n.example.test/',
        legacyConfigurationPresent: false,
      })
      expect(
        await makeResolver({ workflowsEnabled: true, workflowsPublicUrl: 'ftp://bad' }).resolveWorkflowsConfig(),
      ).toEqual({
        enabled: true,
        publicUrl: null,
        legacyConfigurationPresent: false,
      })
    })

    it('lets persisted admin values win over env', async () => {
      const resolver = makeResolver({
        workflowsEnabled: false,
        workflowsPublicUrl: 'https://env-n8n.example.test',
      })
      await resolver.applyPatch({
        workflows: { enabled: true, publicUrl: 'https://n8n.example.com' },
      })

      const config = await resolver.resolveWorkflowsConfig()
      expect(config).toEqual({
        enabled: true,
        publicUrl: 'https://n8n.example.com/',
        legacyConfigurationPresent: false,
      })
    })

    it('persists, prunes on null, and clears back to env/default', async () => {
      const store = new ServerSettingsStore(filePath)

      await store.update({ workflows: { enabled: true, publicUrl: 'https://n8n.example.test' } })
      expect(await store.read()).toEqual({
        workflows: { enabled: true, publicUrl: 'https://n8n.example.test' },
      })

      await store.update({ workflows: { enabled: null } })
      expect(await store.read()).toEqual({ workflows: { publicUrl: 'https://n8n.example.test' } })

      await store.update({ workflows: { publicUrl: null } })
      expect(await store.read()).toEqual({})
    })

    it('reports the resolved config + sources in the view', async () => {
      const resolver = makeResolver({ workflowsEnabled: true })
      await resolver.applyPatch({ workflows: { publicUrl: 'https://n8n.example.test' } })

      const view = await resolver.view()
      expect(view.settings.workflows).toEqual({
        enabled: true,
        publicUrl: 'https://n8n.example.test/',
        legacyConfigurationPresent: false,
      })
      expect(view.sources).toMatchObject({
        'workflows.enabled': 'env',
        'workflows.publicUrl': 'persisted',
      })
    })

    it('reports the env source when a corrupt legacy persisted URL is skipped', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({
          workflows: {
            publicUrl: 'http://n8n:5678',
          },
        }),
      )
      const resolver = makeResolver({
        workflowsPublicUrl: 'https://env-n8n.example.test',
      })

      const view = await resolver.view()
      expect(view.settings.workflows.publicUrl).toBe('https://env-n8n.example.test/')
      expect(view.sources['workflows.publicUrl']).toBe('env')
    })

    it('loads proxy-era settings for migration without reinterpreting the internal URL', async () => {
      await fs.writeFile(
        filePath,
        JSON.stringify({
          workflows: {
            enabled: true,
            n8nUrl: 'http://n8n:5678',
            uiBasePath: '/workflows-ui',
            uiTokenTtlSeconds: 3600,
          },
        }),
      )
      const resolver = makeResolver()

      expect(await resolver.resolveWorkflowsConfig()).toEqual({
        enabled: true,
        publicUrl: null,
        legacyConfigurationPresent: true,
      })

      await resolver.applyPatch({ workflows: { publicUrl: 'https://n8n.example.test' } })
      expect(await new ServerSettingsStore(filePath).read()).toEqual({
        workflows: { enabled: true, publicUrl: 'https://n8n.example.test' },
      })
    })

    it('surfaces legacy env presence without using it as a browser URL', async () => {
      expect(
        await makeResolver({
          workflowsEnabled: true,
          workflowsLegacyConfigurationPresent: true,
        }).resolveWorkflowsConfig(),
      ).toEqual({
        enabled: true,
        publicUrl: null,
        legacyConfigurationPresent: true,
      })
    })
  })

  describe('plugins repo url', () => {
    const DEFAULT = 'https://raw.githubusercontent.com/standardnotes/plugins/main/cdn/dist'

    it('defaults to the Standard Notes repo when nothing is persisted or in env', async () => {
      expect(await makeResolver().resolvePluginsRepoUrl()).toEqual(DEFAULT)
    })

    it('uses the env baseline when set (and strips a trailing slash)', async () => {
      const resolver = makeResolver({ pluginsRepoUrl: 'https://mirror.example.com/plugins/' })
      expect(await resolver.resolvePluginsRepoUrl()).toEqual('https://mirror.example.com/plugins')
    })

    it('lets a persisted admin value win over env', async () => {
      const resolver = makeResolver({ pluginsRepoUrl: 'https://env.example.com/p' })
      await resolver.applyPatch({ plugins: { repoUrl: 'https://persisted.example.com/p' } })
      expect(await resolver.resolvePluginsRepoUrl()).toEqual('https://persisted.example.com/p')
    })

    it('falls through to the default when a persisted/env value is not http(s)', async () => {
      const resolver = makeResolver({ pluginsRepoUrl: 'ftp://nope.example.com' })
      expect(await resolver.resolvePluginsRepoUrl()).toEqual(DEFAULT)

      await fs.writeFile(filePath, JSON.stringify({ plugins: { repoUrl: 'not a url' } }))
      expect(await resolver.resolvePluginsRepoUrl()).toEqual(DEFAULT)
    })

    it('clears the override on null so it falls back to env/default', async () => {
      const resolver = makeResolver({ pluginsRepoUrl: 'https://env.example.com/p' })
      await resolver.applyPatch({ plugins: { repoUrl: 'https://persisted.example.com/p' } })
      await resolver.applyPatch({ plugins: { repoUrl: null } })
      expect(await resolver.resolvePluginsRepoUrl()).toEqual('https://env.example.com/p')
    })

    it('reports the resolved repo url + source in the view', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({ plugins: { repoUrl: 'https://persisted.example.com/p' } })

      const view = await resolver.view()
      expect(view.settings.plugins).toEqual({ repoUrl: 'https://persisted.example.com/p', sameOriginRendering: false })
      expect(view.sources).toMatchObject({ 'plugins.repoUrl': 'persisted' })
    })
  })

  describe('plugins same-origin rendering opt-in', () => {
    it('defaults to OFF when nothing is persisted or in env', async () => {
      expect(await makeResolver().resolvePluginsSameOriginRendering()).toBe(false)
    })

    it('uses the env baseline when set', async () => {
      expect(await makeResolver({ pluginsSameOriginRendering: true }).resolvePluginsSameOriginRendering()).toBe(true)
    })

    it('lets a persisted admin value win over env (both directions)', async () => {
      const resolver = makeResolver({ pluginsSameOriginRendering: false })
      await resolver.applyPatch({ plugins: { sameOriginRendering: true } })
      expect(await resolver.resolvePluginsSameOriginRendering()).toBe(true)

      await resolver.applyPatch({ plugins: { sameOriginRendering: false } })
      expect(await resolver.resolvePluginsSameOriginRendering()).toBe(false)
    })

    it('clears the override on null so it falls back to env/default', async () => {
      const resolver = makeResolver({ pluginsSameOriginRendering: true })
      await resolver.applyPatch({ plugins: { sameOriginRendering: false } })
      await resolver.applyPatch({ plugins: { sameOriginRendering: null } })
      expect(await resolver.resolvePluginsSameOriginRendering()).toBe(true)
    })

    it('reports the resolved value + source in the view', async () => {
      const resolver = makeResolver()
      await resolver.applyPatch({ plugins: { sameOriginRendering: true } })

      const view = await resolver.view()
      expect(view.settings.plugins.sameOriginRendering).toBe(true)
      expect(view.sources).toMatchObject({ 'plugins.sameOriginRendering': 'persisted' })
    })
  })
})
