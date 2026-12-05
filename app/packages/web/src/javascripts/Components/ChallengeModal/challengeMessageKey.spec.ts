import { Challenge, ChallengeReason, SessionStrings } from '@standardnotes/snjs'
import i18next from 'i18next'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import challengeHeadings from '@/Internationalization/Resources/en/challengeHeadings'
import { challengeMessageKey } from './challengeMessageKey'

it('recognizes the shared challenge defaults without translating arbitrary custom labels', () => {
  for (const reason of Object.values(ChallengeReason)) {
    if (typeof reason === 'number' && reason !== ChallengeReason.Custom) {
      const challenge = new Challenge([], reason, false)
      expect(challengeMessageKey(challenge.heading)).toBeDefined()
      if (challenge.subheading) {
        expect(challengeMessageKey(challenge.subheading)).toBeDefined()
      }
    }
  }
  expect(challengeMessageKey('Custom verification provider')).toBeUndefined()
  expect(challengeMessageKey(SessionStrings.RecoverSession())).toBe('challengeSessionResume')
  expect(challengeMessageKey(SessionStrings.EmailInputPlaceholder)).toBe('account:email')
})

it('loads every challenge heading in each selectable locale and preserves the email interpolation', async () => {
  initializeI18n()
  try {
    for (const locale of SUPPORTED_LOCALE_CODES) {
      await changeLanguage(locale)
      for (const key of Object.keys(challengeHeadings)) {
        expect(i18next.getResource(locale, 'auth', key)).toEqual(expect.any(String))
      }
      const email = 'reader@example.test'
      expect(i18next.t('auth:challengeSessionResumeWithEmail', { email })).toContain(email)
    }
  } finally {
    await changeLanguage('en-US')
  }
})
