import { Logger } from 'winston'
import { Result } from '@standardrednotes/domain-core'

import { EmailSenderInterface } from '../../Email/EmailSenderInterface'

import { SendApprovalNotification } from './SendApprovalNotification'
import { GetSetting } from '../GetSetting/GetSetting'

describe('SendApprovalNotification', () => {
  let emailSender: EmailSenderInterface
  let logger: Logger
  let getSetting: jest.Mocked<GetSetting>

  const email = 'approved@example.com'
  const userUuid = '11111111-1111-1111-1111-111111111111'

  const createUseCase = () => new SendApprovalNotification(emailSender, logger, getSetting)

  beforeEach(() => {
    emailSender = {
      acceptanceMode: 'provider',
      isConfigured: jest.fn().mockReturnValue(true),
      sendEmail: jest.fn().mockResolvedValue(true),
    }

    logger = {} as jest.Mocked<Logger>
    logger.error = jest.fn()
    logger.warn = jest.fn()
    getSetting = {
      execute: jest.fn().mockResolvedValue(Result.fail('No locale')),
    } as unknown as jest.Mocked<GetSetting>
  })

  it('should fail if no email is given', async () => {
    const result = await createUseCase().execute({ userUuid, email: '' })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toEqual('Could not send approval notification: missing email.')
    expect(emailSender.isConfigured).not.toHaveBeenCalled()
  })

  it('should skip cleanly when SMTP is not configured', async () => {
    emailSender.isConfigured = jest.fn().mockResolvedValue(false)

    const result = await createUseCase().execute({ userUuid, email })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toBe(false)
    expect(emailSender.sendEmail).not.toHaveBeenCalled()
    // The approval itself succeeded and the admin UI says so, so the skip
    // must not be silent: without this the operator believes the approved
    // user was told.
    expect(logger.warn).toHaveBeenCalledWith(
      `[approval] Email delivery is not configured; the approval notice for user ${userUuid} was not sent.`,
    )
  })

  it('should send the approval email without a sign-in link when no url is given', async () => {
    const result = await createUseCase().execute({ userUuid, email })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toBe(true)

    expect(emailSender.sendEmail).toHaveBeenCalledTimes(1)
    const [to, subject, body, options] = (emailSender.sendEmail as jest.Mock).mock.calls[0]
    expect(to).toEqual(email)
    expect(subject).toEqual('Your account has been approved')
    expect(body).not.toContain('Sign in here')
    expect(options).toEqual({
      deliverySource: 'account',
      deliveryId: expect.stringMatching(/^account-approval-[0-9a-f]{64}$/),
    })
  })

  it('should append the trimmed sign-in link with trailing slashes stripped', async () => {
    await createUseCase().execute({ userUuid, email, signInUrl: '  https://notes.example.com//  ' })

    const body = (emailSender.sendEmail as jest.Mock).mock.calls[0][2] as string
    expect(body).toContain('Sign in here: https://notes.example.com')
    expect(body).not.toContain('example.com/')
  })

  it('renders the approval email in the account language and keeps the sign-in link', async () => {
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'fr' }))
    const result = await createUseCase().execute({ userUuid, email, signInUrl: 'https://notes.example.com/' })
    expect(result.getValue()).toBe(true)

    expect(emailSender.sendEmail).toHaveBeenCalledWith(
      email,
      'Votre compte a été approuvé',
      expect.stringContaining('Connectez-vous ici : https://notes.example.com'),
      expect.objectContaining({ deliverySource: 'account' }),
    )
  })

  it('should treat a blank sign-in url as no link at all', async () => {
    await createUseCase().execute({ userUuid, email, signInUrl: '   ' })

    const body = (emailSender.sendEmail as jest.Mock).mock.calls[0][2] as string
    expect(body).not.toContain('Sign in here')
  })

  it('should report the sender saying it did not dispatch', async () => {
    emailSender.sendEmail = jest.fn().mockResolvedValue(false)

    const result = await createUseCase().execute({ userUuid, email })

    expect(result.isFailed()).toBe(false)
    expect(result.getValue()).toBe(false)
  })

  it('should fail without leaking the email address when the sender throws', async () => {
    emailSender.sendEmail = jest.fn().mockRejectedValue(new Error('smtp down'))

    const result = await createUseCase().execute({ userUuid, email })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toEqual('Could not send approval notification.')
    expect(logger.error).toHaveBeenCalledWith('[approval] Failed to send an approval notification.', {
      errorType: 'Error',
      errorCode: undefined,
      status: undefined,
    })
    expect(JSON.stringify((logger.error as jest.Mock).mock.calls)).not.toContain('smtp down')
  })
})
