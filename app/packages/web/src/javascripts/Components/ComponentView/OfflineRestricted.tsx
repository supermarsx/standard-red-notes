import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'

const OfflineRestricted: FunctionComponent = () => {
  const { t } = useTranslation(['errors', 'notes'])
  return (
    <div className={'sn-component'}>
      <div className={'sk-panel static'}>
        <div className={'sk-panel-content'}>
          <div className={'sk-panel-section stretch'}>
            <div className={'sk-panel-column'} />
            <div className="text-base font-bold">{t('legacyEditorOfflineTitle')}</div>
            <div className={'sk-subtitle'}>{t('legacyEditorOfflineDescription')}</div>
            <div className={'sk-panel-row'} />
            <div className={'sk-panel-row'}>
              <div className={'sk-panel-column'}>
                <div className={'sk-p'}>
                  {t('legacyEditorOfflineContinue', { editor: t('notes:noteTypePickerPlain') })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default OfflineRestricted
