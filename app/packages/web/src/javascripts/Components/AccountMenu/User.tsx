import { observer } from 'mobx-react-lite'
import { PrefKey, User as UserType } from '@standardrednotes/snjs'
import usePreference from '@/Hooks/usePreference'
import { useApplication } from '../ApplicationProvider'
import { useTranslation } from 'react-i18next'

function AccountIdentity({ email }: { email: string }) {
  const profile = usePreference(PrefKey.AccountProfile)
  const displayName = typeof profile?.displayName === 'string' ? profile.displayName.trim() : ''
  return (
    <>
      <div className="sk-h1 sk-bold wrap" dir="auto">
        {displayName || email}
      </div>
      {displayName && (
        <div className="sk-subtitle neutral wrap" dir="auto">
          {email}
        </div>
      )}
    </>
  )
}

const User = () => {
  const application = useApplication()
  const { t } = useTranslation('auth')

  const { server } = application.accountMenuController
  const { errorMessage } = application.syncStatusController
  const user = application.sessions.getUser() as UserType

  return (
    <div className="sk-panel-section">
      {errorMessage && (
        <div className="sk-notification danger">
          <div className="sk-notification-title">{t('syncUnreachable')}</div>
          <div className="sk-notification-text">{t('syncUnreachableMessage')}</div>
          <details className="sk-notification-text mt-1">
            <summary className="cursor-pointer">{t('errors:recoveryDetails')}</summary>
            <pre dir="auto" className="mt-1 break-words whitespace-pre-wrap">
              {errorMessage}
            </pre>
          </details>
        </div>
      )}
      <div className="sk-panel-row">
        <div className="sk-panel-column">
          <AccountIdentity key={`${application.identifier}:${user.uuid}`} email={user.email} />
          <div className="sk-subtitle neutral">{server}</div>
        </div>
      </div>
      <div className="sk-panel-row" />
    </div>
  )
}

export default observer(User)
