import 'reflect-metadata'

import { Logger } from 'winston'
import { EMAIL_LOCALES, Result, SettingName } from '@standardrednotes/domain-core'

import { EmailConfirmationTokenRepositoryInterface } from '../../EmailConfirmation/EmailConfirmationTokenRepositoryInterface'
import { confirmationEmail } from '../../Email/ConfirmationEmailCopy'
import { EmailSenderInterface } from '../../Email/EmailSenderInterface'
import { DEFAULT_REGISTRATION_CONFIG, RegistrationConfig } from '../../Registration/RegistrationConfig'
import { hashEmailConfirmationToken } from '../../EmailConfirmation/hashEmailConfirmationToken'

import { SendEmailConfirmation } from './SendEmailConfirmation'
import { GetSetting } from '../GetSetting/GetSetting'

describe('SendEmailConfirmation', () => {
  let tokenRepository: jest.Mocked<EmailConfirmationTokenRepositoryInterface>
  let emailSender: jest.Mocked<EmailSenderInterface>
  let logger: jest.Mocked<Logger>
  let getSetting: jest.Mocked<GetSetting>

  const config = (over: Partial<RegistrationConfig> = {}): RegistrationConfig => ({
    ...DEFAULT_REGISTRATION_CONFIG,
    emailConfirmationEnabled: true,
    emailConfirmationBaseUrl: 'https://notes.example.com',
    ...over,
  })

  const createUseCase = () => new SendEmailConfirmation(tokenRepository, emailSender, logger, getSetting)

  beforeEach(() => {
    tokenRepository = {
      save: jest.fn(),
      findByHashedToken: jest.fn(),
      deleteAllForUser: jest.fn(),
      deleteExpiredOrConsumed: jest.fn().mockResolvedValue(0),
    }
    emailSender = {
      acceptanceMode: 'provider',
      isConfigured: jest.fn().mockReturnValue(true),
      sendEmail: jest.fn().mockResolvedValue(true),
    }
    logger = { debug: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as jest.Mocked<Logger>
    getSetting = {
      execute: jest.fn().mockResolvedValue(Result.fail('No locale')),
    } as unknown as jest.Mocked<GetSetting>
  })

  it('stores only the HASH of the token (never the raw token) and emails a link containing the raw token', async () => {
    const result = await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toBe(true)
    expect(tokenRepository.save).toHaveBeenCalledTimes(1)

    const savedToken = tokenRepository.save.mock.calls[0][0]
    // The persisted value is a 64-char sha256 hex, not the raw token in the link.
    expect(savedToken.props.hashedToken).toMatch(/^[a-f0-9]{64}$/)

    const [, , body] = emailSender.sendEmail.mock.calls[0]
    const rawToken = decodeURIComponent(body.match(/email_confirmation=([^\s&]+)/)![1])
    expect(hashEmailConfirmationToken(rawToken)).toBe(savedToken.props.hashedToken)
    expect(body).not.toContain(savedToken.props.hashedToken)
    expect(emailSender.sendEmail.mock.calls[0][3]).toEqual({
      deliverySource: 'account',
      deliveryId: expect.stringMatching(/^email-confirmation-[0-9a-f]{64}$/),
      expiresAt: savedToken.props.expiresAt.getTime(),
      supersessionKey: expect.stringMatching(/^confirmation-user-[0-9a-f]{64}$/),
    })
  })

  it('sets a ~24h expiry on the token', async () => {
    await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    const saved = tokenRepository.save.mock.calls[0][0]
    const ttlHours = (saved.props.expiresAt.getTime() - saved.props.createdAt.getTime()) / (60 * 60 * 1000)
    expect(ttlHours).toBeCloseTo(24, 5)
    expect(saved.props.consumed).toBe(false)
  })

  it('stores the token but returns false (not emailed) when SMTP is unconfigured', async () => {
    emailSender.isConfigured.mockReturnValue(false)

    const result = await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    expect(result.getValue()).toBe(false)
    expect(tokenRepository.save).toHaveBeenCalledTimes(1)
    expect(emailSender.sendEmail).not.toHaveBeenCalled()
  })

  it('uses the configured subject/body template', async () => {
    await createUseCase().execute({
      userUuid: 'u-1',
      email: 'a@b.co',
      locale: 'fr',
      registrationConfig: config({
        emailConfirmationSubject: 'Verify!',
        emailConfirmationBody: 'Link: {{confirmation_url}}',
      }),
    })

    const [to, subject, body] = emailSender.sendEmail.mock.calls[0]
    expect(to).toBe('a@b.co')
    expect(subject).toBe('Verify!')
    expect(body).toMatch(/^Link: https:\/\/notes\.example\.com\/\?email_confirmation=/)
  })

  it('prefers the saved account language to the resend language for the built-in template', async () => {
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'fr' }))
    await createUseCase().execute({
      userUuid: 'u-1',
      email: 'a@b.co',
      locale: 'pt-PT',
      registrationConfig: config(),
    })

    expect(getSetting.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userUuid: 'u-1', settingName: SettingName.NAMES.AccountEmailLocale }),
    )
    const [, subject, body] = emailSender.sendEmail.mock.calls[0]
    expect(subject).toBe('Confirmez votre adresse courriel')
    expect(body).toContain('Ce lien expire dans 24 heures.')
    const rawToken = decodeURIComponent(body.match(/email_confirmation=([^\s&]+)/)![1])
    expect(hashEmailConfirmationToken(rawToken)).toBe(tokenRepository.save.mock.calls[0][0].props.hashedToken)
  })

  it('localises each built-in field independently and appends the URL to a custom body when needed', () => {
    const url = 'https://notes.example.test/?email_confirmation=example'
    const subjectOnly = confirmationEmail(config({ emailConfirmationSubject: 'Verify!' }), url, 24, 'fr')
    expect(subjectOnly.subject).toBe('Verify!')
    expect(subjectOnly.body).toContain('Ce lien expire dans 24 heures.')

    const bodyOnly = confirmationEmail(config({ emailConfirmationBody: 'Custom body.' }), url, 24, 'fr')
    expect(bodyOnly.subject).toBe('Confirmez votre adresse courriel')
    expect(bodyOnly.body).toBe(`Custom body.\n\n${url}`)
  })

  it('keeps the confirmation link and expiry in every language', () => {
    const url = 'https://notes.example.test/?email_confirmation=example'
    for (const locale of EMAIL_LOCALES) {
      const { subject, body } = confirmationEmail(config(), url, 24, locale)
      expect(body.split(url)).toHaveLength(2)
      expect(body).toContain((24).toLocaleString(locale))
      expect(body).not.toContain('{{')
      if (!locale.startsWith('en-')) {
        expect(subject).not.toBe(DEFAULT_REGISTRATION_CONFIG.emailConfirmationSubject)
      }
    }
  })

  it('invalidates prior tokens BEFORE saving the new one, then prunes expired/consumed rows', async () => {
    const order: string[] = []
    tokenRepository.deleteAllForUser.mockImplementation(async () => {
      order.push('deleteAllForUser')
    })
    tokenRepository.save.mockImplementation(async () => {
      order.push('save')
    })

    await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    expect(tokenRepository.deleteAllForUser).toHaveBeenCalledWith('u-1')
    // Ordering matters: deleting after save would remove the token we just issued.
    expect(order).toEqual(['deleteAllForUser', 'save'])
    expect(tokenRepository.deleteExpiredOrConsumed).toHaveBeenCalledTimes(1)
  })

  it('still issues the token when the opportunistic cleanup fails (non-fatal)', async () => {
    tokenRepository.deleteExpiredOrConsumed.mockRejectedValue(new Error('gc boom'))

    const result = await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toBe(true)
    expect(tokenRepository.save).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalled()
  })

  it('fails gracefully when persistence throws', async () => {
    tokenRepository.save.mockRejectedValue(new Error('db down'))

    const result = await createUseCase().execute({ userUuid: 'u-1', email: 'a@b.co', registrationConfig: config() })

    expect(result.isFailed()).toBe(true)
    expect(logger.error).toHaveBeenCalled()
  })

  it('fails without issuing a token when the user identifier or email is missing', async () => {
    const noEmail = await createUseCase().execute({ userUuid: 'u-1', email: '', registrationConfig: config() })
    const noUuid = await createUseCase().execute({ userUuid: '', email: 'a@b.co', registrationConfig: config() })

    expect(noEmail.isFailed()).toBe(true)
    expect(noEmail.getError()).toContain('missing user identifier')
    expect(noUuid.isFailed()).toBe(true)
    expect(tokenRepository.save).not.toHaveBeenCalled()
  })

  describe('isDeliveryConfigured', () => {
    it.each([true, false])('reports what the sender reports (%s)', async (configured) => {
      emailSender.isConfigured = jest.fn().mockResolvedValue(configured)

      await expect(createUseCase().isDeliveryConfigured()).resolves.toBe(configured)
    })

    it('reports false when the sender cannot answer, so a lockout is never risked', async () => {
      emailSender.isConfigured = jest.fn().mockRejectedValue(new Error('relay unreachable'))

      await expect(createUseCase().isDeliveryConfigured()).resolves.toBe(false)
    })
  })
})
