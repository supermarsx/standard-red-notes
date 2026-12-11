import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'

type Props = {
  deprecationMessage: string | undefined
  dismissDeprecationMessage: () => void
}

const IsDeprecated: FunctionComponent<Props> = ({ deprecationMessage, dismissDeprecationMessage }) => {
  const { t } = useTranslation('errors')
  return (
    <div className={'sn-component'}>
      <div className="border-border bg-contrast text-text flex min-h-[1.625rem] w-full items-center justify-between border-b px-2 py-2.5 select-none">
        <div className={'left'} role="status">
          <div className={'sk-app-bar-item'}>
            <div className="text-warning text-xs font-bold">{t('legacyEditorDeprecated')}</div>
            {deprecationMessage?.trim() && (
              <div className="text-xs" dir="auto">
                {deprecationMessage}
              </div>
            )}
          </div>
        </div>
        <div className={'right'}>
          <Button primary onClick={dismissDeprecationMessage} small>
            {t('legacyEditorDismiss')}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default IsDeprecated
