import { Result, UniqueEntityId, UseCaseInterface } from '@standardrednotes/domain-core'
import { v4 as uuidv4 } from 'uuid'
import { Logger } from 'winston'

import { EmailConfirmationToken } from '../../EmailConfirmation/EmailConfirmationToken'
import { EmailConfirmationTokenRepositoryInterface } from '../../EmailConfirmation/EmailConfirmationTokenRepositoryInterface'
import {
  generateRawEmailConfirmationToken,
  hashEmailConfirmationToken,
} from '../../EmailConfirmation/hashEmailConfirmationToken'
import { EmailSenderInterface } from '../../Email/EmailSenderInterface'
import { confirmationEmail } from '../../Email/ConfirmationEmailCopy'
import { getEmailLocale } from '../../Email/GetEmailLocale'
import { createEmailDeliveryId } from '../../Email/EmailDeliveryId'
import { buildConfirmationUrl } from '../../Registration/RegistrationConfig'

import { SendEmailConfirmationDTO } from './SendEmailConfirmationDTO'
import { safeErrorLogMetadata } from '../../Logging/SafeLog'
import { GetSetting } from '../GetSetting/GetSetting'

/**
 * Standard Red Notes: issues a single-use, expiring email-confirmation token for
 * a user and emails them the verification link. Only the token's SHA-256 hash is
 * persisted; the raw token lives solely in the emailed link and is never logged.
 *
 * Returns Result.ok(true) when an email was actually dispatched, Result.ok(false)
 * when the token was stored but SMTP is not configured (so callers can surface a
 * "check your email" message only when delivery is possible). A storage failure
 * returns Result.fail.
 */
export class SendEmailConfirmation implements UseCaseInterface<boolean> {
  static readonly EXPIRATION_HOURS = 24

  constructor(
    private tokenRepository: EmailConfirmationTokenRepositoryInterface,
    private emailSender: EmailSenderInterface,
    private logger: Logger,
    private getSetting: GetSetting,
  ) {}

  /**
   * Whether this deployment can currently deliver a confirmation link at all.
   *
   * Register asks BEFORE it decides to create an account unconfirmed: an
   * unconfirmed account whose link cannot be sent is a permanent lockout, and
   * "the use case is wired" is not the same question as "mail can leave".
   * An unanswerable sender reports false, which keeps the new account usable.
   */
  async isDeliveryConfigured(): Promise<boolean> {
    try {
      return await this.emailSender.isConfigured()
    } catch {
      return false
    }
  }

  async execute(dto: SendEmailConfirmationDTO): Promise<Result<boolean>> {
    if (!dto.userUuid || !dto.email) {
      return Result.fail('Could not send email confirmation: missing user identifier.')
    }

    try {
      const locale = (await getEmailLocale(this.getSetting, dto.userUuid)) ?? dto.locale
      const rawToken = generateRawEmailConfirmationToken()
      const hashedToken = hashEmailConfirmationToken(rawToken)
      const now = new Date()
      const expiresAt = new Date(now.getTime() + SendEmailConfirmation.EXPIRATION_HOURS * 60 * 60 * 1000)

      const token = EmailConfirmationToken.create(
        {
          userUuid: dto.userUuid,
          email: dto.email,
          hashedToken,
          expiresAt,
          consumed: false,
          createdAt: now,
        },
        new UniqueEntityId(uuidv4()),
      ).getValue()

      // Invalidate any prior outstanding tokens for this user (delete them) so
      // only the token we are about to issue is valid, and this also prunes the
      // user's consumed/expired rows. Must run BEFORE save so the new token
      // survives.
      await this.tokenRepository.deleteAllForUser(dto.userUuid)

      await this.tokenRepository.save(token)

      // Opportunistic, best-effort GC of other users' consumed/expired rows to
      // bound table growth. Never let a cleanup failure fail the issuance.
      try {
        await this.tokenRepository.deleteExpiredOrConsumed(now)
      } catch (cleanupError) {
        this.logger.warn('[email-confirmation] Token cleanup failed (non-fatal).', safeErrorLogMetadata(cleanupError))
      }

      if (!(await this.emailSender.isConfigured())) {
        // Token is stored; without SMTP there is simply no way to deliver the link.
        this.logger.warn(
          `[email-confirmation] SMTP is not configured; confirmation email for user ${dto.userUuid} was not sent.`,
        )

        return Result.ok(false)
      }

      const url = buildConfirmationUrl(dto.registrationConfig.emailConfirmationBaseUrl, rawToken)
      const { subject, body } = confirmationEmail(
        dto.registrationConfig,
        url,
        SendEmailConfirmation.EXPIRATION_HOURS,
        locale,
      )

      const emailed = await this.emailSender.sendEmail(dto.email, subject, body, {
        deliverySource: 'account',
        deliveryId: createEmailDeliveryId('email-confirmation', token.id.toString()),
        expiresAt: expiresAt.getTime(),
        supersessionKey: createEmailDeliveryId('confirmation-user', dto.userUuid),
      })

      return Result.ok(emailed)
    } catch (error) {
      this.logger.error('[email-confirmation] Failed to send a confirmation email.', {
        userId: dto.userUuid,
        ...safeErrorLogMetadata(error),
      })

      return Result.fail('Could not send email confirmation.')
    }
  }
}
