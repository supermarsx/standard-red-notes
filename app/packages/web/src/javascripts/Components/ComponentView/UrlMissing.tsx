import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  componentName: string
}

const UrlMissing: FunctionComponent<Props> = ({ componentName }) => {
  const { t } = useTranslation(['errors', 'notes'])
  return (
    <div className={'sn-component'}>
      <div className={'sk-panel static'}>
        <div className={'sk-panel-content'}>
          <div className={'sk-panel-section stretch'}>
            <div className={'sk-panel-section-title'}>{t('legacyEditorMissingUrl')}</div>
            <p>{t('legacyEditorMissingUrlContinue', { componentName, editor: t('notes:noteTypePickerPlain') })}</p>
            <br />
            <p>{t('legacyEditorAskAdministrator')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default UrlMissing
