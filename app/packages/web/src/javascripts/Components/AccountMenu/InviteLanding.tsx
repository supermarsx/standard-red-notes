import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { BrandLockup } from '@/Branding/BrandMark'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '../ApplicationProvider'
import Button from '../Button/Button'
import { AccountMenuPane } from './AccountMenuPane'
import MenuPaneSelector from './MenuPaneSelector'
import SignInPane from './SignIn'

type Props = {
  mainApplicationGroup: WebApplicationGroup
  token?: string
  onSignIn: () => void
  onLeave: () => void
}

export default function InviteLanding({ mainApplicationGroup, token, onLeave, onSignIn }: Props) {
  const application = useApplication()
  const { t } = useTranslation('auth')
  const [pane, setPane] = useState(AccountMenuPane.Register)
  const [usingInviteServer, setUsingInviteServer] = useState(
    () => application.getHost.execute().getValue() === window.defaultSyncServer,
  )
  const [changingServer, setChangingServer] = useState(false)
  const [serverError, setServerError] = useState(false)

  const useInviteServer = async () => {
    setChangingServer(true)
    setServerError(false)
    try {
      await application.setCustomHost(window.defaultSyncServer, window.websocketUrl || undefined)
      application.accountMenuController.setServer(window.defaultSyncServer)
      setUsingInviteServer(true)
    } catch {
      setServerError(true)
    } finally {
      setChangingServer(false)
    }
  }

  return (
    <main aria-labelledby="invite-title" className="sn-component bg-default text-text h-full overflow-y-auto">
      <div className="relative isolate mx-auto flex min-h-full max-w-6xl flex-col items-center justify-center gap-6 overflow-hidden px-4 py-10 md:flex-row md:gap-12 md:px-10">
        <div
          aria-hidden="true"
          className="text-info pointer-events-none absolute inset-x-0 top-3 -z-10 text-center text-[clamp(5rem,25vw,21rem)] leading-none font-black tracking-tighter uppercase opacity-[0.10] select-none md:top-[12%]"
        >
          {t('inviteBackdrop')}
        </div>
        <header className="w-full max-w-sm px-3 md:max-w-md">
          <BrandLockup size={36} className="text-text mb-3 text-sm" />
          <h1 id="invite-title" className="mb-2">
            <span className="block text-4xl leading-tight font-bold tracking-tight md:text-5xl">
              {token === undefined ? t('account:signIn') : t('inviteTitle')}
            </span>
          </h1>
          {token !== undefined && <p className="text-passive-1 text-base">{t('inviteIntro')}</p>}
        </header>
        <section
          aria-label={token === undefined ? t('account:signIn') : t('createAccount')}
          className="border-border bg-default w-full max-w-sm rounded-xl border border-solid px-2 py-4 shadow-lg"
        >
          {token === undefined ? (
            <SignInPane setMenuPane={onLeave} onClose={onLeave} />
          ) : usingInviteServer ? (
            <MenuPaneSelector
              mainApplicationGroup={mainApplicationGroup}
              menuPane={pane}
              setMenuPane={(next) => (next === AccountMenuPane.GeneralMenu ? onLeave() : setPane(next))}
              closeMenu={onLeave}
              inviteToken={token}
            />
          ) : (
            <div className="px-3">
              <p className="mb-3">{t('inviteServerMismatch')}</p>
              {serverError && (
                <p role="alert" className="text-danger mb-2">
                  {t('inviteServerError')}
                </p>
              )}
              <Button
                label={t('useInviteServer')}
                primary
                fullWidth
                disabled={changingServer}
                onClick={useInviteServer}
              />
              <Button
                className="mt-2"
                label={t('common:cancel')}
                fullWidth
                disabled={changingServer}
                onClick={onLeave}
              />
            </div>
          )}
          {token !== undefined && usingInviteServer && pane === AccountMenuPane.Register && (
            <p className="border-border mt-3 border-0 border-t border-solid px-3 pt-3 text-sm">
              {t('alreadyHaveAccount')}{' '}
              <button
                type="button"
                className="text-info cursor-pointer border-0 bg-transparent p-0 font-semibold underline"
                onClick={onSignIn}
              >
                {t('account:signIn')}
              </button>
            </p>
          )}
        </section>
      </div>
    </main>
  )
}
