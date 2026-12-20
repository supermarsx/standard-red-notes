import { Challenge, ChallengeReason, ChallengeStrings, SessionStrings } from '@standardrednotes/snjs'
import { KeyParamsOrigination } from '@standardnotes/common'
import { KeyRecoveryStrings } from '@standardrednotes/encryption'
import i18next from 'i18next'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import challengeHeadings from '@/Internationalization/Resources/en/challengeHeadings'
import { challengeMessageKey, keyRecoveryChallengeHeading, namedVaultChallengeHeading } from './challengeMessageKey'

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
  expect(challengeMessageKey(KeyRecoveryStrings.KeyRecoveryLoginFlowReason)).toBe('keyRecoveryRevalidateSession')
  expect(challengeMessageKey(KeyRecoveryStrings.KeyRecoveryPasswordRequired)).toBe('keyRecoveryPasswordRequired')
})

it('recognizes vault password challenge headings without reinterpreting arbitrary custom challenges', () => {
  const name = 'Vault draft “<private>”'
  const makeChallenge = (heading: string, subheading?: string) =>
    new Challenge([], ChallengeReason.Custom, true, heading, subheading)
  expect(
    namedVaultChallengeHeading(makeChallenge(ChallengeStrings.UnlockVault(name), ChallengeStrings.EnterVaultPassword)),
  ).toEqual({ key: 'sharing:vaultCardUnlockNamed', name })
  expect(
    namedVaultChallengeHeading(makeChallenge(ChallengeStrings.DeleteVault(name), ChallengeStrings.EnterVaultPassword)),
  ).toEqual({ key: 'sharing:vaultCardDeleteNamed', name })
  expect(namedVaultChallengeHeading(makeChallenge(ChallengeStrings.DeleteVault(name)))).toBeUndefined()
})

it('loads every challenge heading in each selectable locale and preserves the email interpolation', async () => {
  initializeI18n()
  const createdAt = new Date(2026, 2, 15, 17, 26)
  const t = i18next.getFixedT(null, 'auth')
  try {
    for (const locale of SUPPORTED_LOCALE_CODES) {
      await changeLanguage(locale)
      for (const key of Object.keys(challengeHeadings)) {
        expect(i18next.getResource(locale, 'auth', key)).toEqual(expect.any(String))
      }
      const email = 'reader@example.test'
      expect(i18next.t('auth:challengeSessionResumeWithEmail', { email })).toContain(email)
      const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(createdAt)
      for (const origination of Object.values(KeyParamsOrigination)) {
        expect(keyRecoveryChallengeHeading({ origination, createdAt }, t, locale)).toContain(date)
      }
    }
  } finally {
    await changeLanguage('en-US')
  }
})

it('preserves the recovery date and distinguishes account passwords from app passcodes', async () => {
  initializeI18n()
  await changeLanguage('fr')
  const t = i18next.getFixedT(null, 'auth')
  try {
    const origination = KeyParamsOrigination.PasscodeChange
    const createdAt = new Date(2026, 2, 15, 17, 26)
    const date = new Intl.DateTimeFormat('fr', { dateStyle: 'long', timeStyle: 'short' }).format(createdAt)
    expect(keyRecoveryChallengeHeading({ origination, createdAt }, t, 'fr')).toBe(
      `Saisissez le code de l’application que vous avez défini lors de sa modification le ${date}.`,
    )
    expect(keyRecoveryChallengeHeading({ origination }, t, 'fr')).toBe(t('challengeEnterPasscode'))
    expect(keyRecoveryChallengeHeading({ origination: KeyParamsOrigination.Registration }, t, 'fr')).toBe(
      t('challengeAccountPassword'),
    )
    expect(keyRecoveryChallengeHeading({ createdAt }, t, 'fr')).toBe(t('challengeAccountPassword'))
  } finally {
    await changeLanguage('en-US')
  }
})
