import { Result, UseCaseInterface } from '@standardrednotes/domain-core'
import { Logger } from 'winston'

import { EmailSenderInterface } from '../../Email/EmailSenderInterface'
import { approvalEmail } from '../../Email/AccessEmailCopy'
import { getEmailLocale } from '../../Email/GetEmailLocale'
import { GetSetting } from '../GetSetting/GetSetting'
import { createEmailDeliveryId } from '../../Email/EmailDeliveryId'
import { safeErrorLogMetadata } from '../../Logging/SafeLog'

/**
 * Standard Red Notes: emails an approved user that their account is now active and
 * they can sign in. Reuses the same EmailSender/SMTP infra as the email-confirmation
 * flow. BEST-EFFORT: a send failure never fails the approval, and it is skipped
 * cleanly (Result.ok(false)) when SMTP is not configured. Nothing sensitive is
 * logged.
 *
 * Returns Result.ok(true) when an email was dispatched, Result.ok(false) when SMTP
 * is unconfigured (or the send returned false), and Result.fail only on an
 * unexpected error (which the caller ignores).
 */
export class SendApprovalNotification implements UseCaseInterface<boolean> {
  constructor(
    private emailSender: EmailSenderInterface,
    private logger: Logger,
    private getSetting: GetSetting,
  ) {}

  async execute(dto: { userUuid: string; email: string; signInUrl?: string }): Promise<Result<boolean>> {
    if (!dto.userUuid || !dto.email) {
      return Result.fail('Could not send approval notification: missing email.')
    }

    try {
      if (!(await this.emailSender.isConfigured())) {
        // The approval itself already succeeded and the admin UI reports that,
        // so a silent skip here left an operator believing the user had been
        // told. Mirror SendEmailConfirmation and say so.
        this.logger.warn(
          `[approval] Email delivery is not configured; the approval notice for user ${dto.userUuid} was not sent.`,
        )

        return Result.ok(false)
      }

      const base = (dto.signInUrl ?? '').trim().replace(/\/+$/, '')
      const locale = await getEmailLocale(this.getSetting, dto.userUuid)
      const { subject, body } = approvalEmail(base, locale)
      const emailed = await this.emailSender.sendEmail(dto.email, subject, body, {
        deliverySource: 'account',
        deliveryId: createEmailDeliveryId('account-approval', dto.userUuid),
      })

      return Result.ok(emailed)
    } catch (error) {
      this.logger.error('[approval] Failed to send an approval notification.', safeErrorLogMetadata(error))

      return Result.fail('Could not send approval notification.')
    }
  }
}
