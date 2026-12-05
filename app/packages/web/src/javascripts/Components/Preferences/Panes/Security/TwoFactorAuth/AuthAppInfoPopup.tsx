import Icon from '@/Components/Icon/Icon'
import { Hovercard, HovercardAnchor, useHovercardStore } from '@ariakit/react'
import { useTranslation } from 'react-i18next'

const AuthAppInfoTooltip = () => {
  const { t } = useTranslation(['settings', 'common'])
  const infoHovercard = useHovercardStore({
    showTimeout: 100,
  })

  return (
    <>
      <HovercardAnchor
        store={infoHovercard}
        render={<button type="button" className="flex items-center" aria-label={t('common:help')} />}
      >
        <Icon type="info" />
      </HovercardAnchor>
      <Hovercard store={infoHovercard} className="border-border bg-default max-w-76 rounded border px-3 py-2 text-sm">
        {t('totpAuthenticatorBackupHelp')}
      </Hovercard>
    </>
  )
}

export default AuthAppInfoTooltip
