import { ImportModalController } from '@/Components/ImportModal/ImportModalController'
import { observer } from 'mobx-react-lite'
import Button from '../Button/Button'
import Icon from '../Icon/Icon'
import { useApplication } from '../ApplicationProvider'
import { FeatureName } from '@/Controllers/FeatureName'
import { NativeFeatureIdentifier, FeatureStatus } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'

type Props = {
  setFiles: ImportModalController['setFiles']
  selectFiles: (service?: string) => Promise<void>
}

const ImportModalInitialPage = ({ setFiles, selectFiles }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('settings')

  return (
    <>
      <button
        onClick={() => selectFiles()}
        className="border-info flex min-h-[30vh] w-full flex-col items-center justify-center gap-2 rounded border-2 border-dashed p-2 hover:border-4"
        onDragStart={(e) => e.preventDefault()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const files = Array.from(e.dataTransfer.files)
          setFiles(files)
        }}
      >
        <div className="text-lg font-semibold">{t('importUiDrag')}</div>
        <div className="text-sm">{t('importUiPick')}</div>
      </button>
      <div className="my-4 w-full text-center">{t('importUiSources')}</div>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Button className="flex items-center !py-2" onClick={() => selectFiles('standard-notes-backup')}>
          <Icon type="archive" className="text-info mr-2" />
          {t('importUiSourceBackup')}
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('evernote')}>
          <Icon type="evernote" className="mr-2 text-[#14cc45]" />
          Evernote
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('google-keep')}>
          <Icon type="gkeep" className="mr-2 text-[#fbbd00]" />
          Google Keep
        </Button>
        <Button
          className="flex items-center !py-2"
          title={t('importUiOneNoteHelp')}
          onClick={() => selectFiles('onenote')}
        >
          <Icon type="rich-text" className="mr-2 text-[#7719aa]" />
          {t('importUiOneNote')}
        </Button>
        <Button
          className="flex items-center !py-2"
          title={t('importUiZohoHelp')}
          onClick={() => selectFiles('zoho-notebook')}
        >
          <Icon type="rich-text" className="mr-2 text-[#f9b21d]" />
          {t('importUiZoho')}
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('simplenote')}>
          <Icon type="simplenote" className="mr-2 text-[#3360cc]" />
          Simplenote
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('aegis')}>
          <Icon type="aegis" className="mr-2 rounded bg-[#0d47a1] p-1 text-[#fff]" size="normal" />
          Aegis
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('plaintext')}>
          <Icon type="plain-text" className="text-info mr-2" />
          {t('importUiPlain')}
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('html')}>
          <Icon type="rich-text" className="text-accessory-tint-2 mr-2" />
          HTML
        </Button>
        <Button
          className="flex items-center !py-2"
          onClick={() => {
            const isEntitledToSuper =
              application.features.getFeatureStatus(
                NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SuperEditor).getValue(),
              ) === FeatureStatus.Entitled
            if (!isEntitledToSuper) {
              application.showPremiumModal(FeatureName.Super)
              return
            }
            selectFiles('super').catch(console.error)
          }}
        >
          <Icon type="file-doc" className="text-accessory-tint-1 mr-2" />
          {t('importUiSuperNote')}
        </Button>
        <Button
          className="flex items-center !py-2"
          onClick={() => {
            const isEntitledToSuper =
              application.features.getFeatureStatus(
                NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SuperEditor).getValue(),
              ) === FeatureStatus.Entitled
            if (!isEntitledToSuper) {
              application.showPremiumModal(FeatureName.Super)
              return
            }
            selectFiles('docx').catch(console.error)
          }}
        >
          <Icon type="rich-text" className="mr-2 text-[#2b579a]" />
          {t('documentFormatWord')}
        </Button>
        <Button
          className="flex items-center !py-2"
          onClick={() => {
            const isEntitledToSuper =
              application.features.getFeatureStatus(
                NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SuperEditor).getValue(),
              ) === FeatureStatus.Entitled
            if (!isEntitledToSuper) {
              application.showPremiumModal(FeatureName.Super)
              return
            }
            selectFiles('odt').catch(console.error)
          }}
        >
          <Icon type="file-doc" className="mr-2 text-[#0b7cb8]" />
          {t('documentFormatOpenDocument')}
        </Button>
        <Button className="flex items-center !py-2" onClick={() => selectFiles('csv-markdown')}>
          <Icon type="toc" className="text-info mr-2" />
          {t('importUiMarkdownCsv')}
        </Button>
        <Button
          className="flex items-center !py-2"
          onClick={() => {
            const isEntitledToSuper =
              application.features.getFeatureStatus(
                NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SuperEditor).getValue(),
              ) === FeatureStatus.Entitled
            if (!isEntitledToSuper) {
              application.showPremiumModal(FeatureName.Super)
              return
            }
            selectFiles('csv-spreadsheet').catch(console.error)
          }}
        >
          <Icon type="spreadsheets" className="text-accessory-tint-3 mr-2" />
          {t('importUiSpreadsheetCsv')}
        </Button>
      </div>
    </>
  )
}

export default observer(ImportModalInitialPage)
