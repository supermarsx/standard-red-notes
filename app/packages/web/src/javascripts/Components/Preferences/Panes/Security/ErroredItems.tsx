import { observer } from 'mobx-react-lite'
import { Fragment, FunctionComponent, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text, Title, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { ClientDisplayableError, ContentType, EncryptedItemInterface } from '@standardrednotes/snjs'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString, sanitizeFileName } from '@standardrednotes/utils'
import Button from '@/Components/Button/Button'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import { ErrorCircle } from '@/Components/UIElements/ErrorCircle'
import { useApplication } from '@/Components/ApplicationProvider'
import { storageNamespaces, translatedContentTypeLabel } from '../Storage/storageDisplay'

const ErroredItems: FunctionComponent = () => {
  const application = useApplication()
  const { t, i18n } = useTranslation(storageNamespaces)
  const [erroredItems, setErroredItems] = useState(application.items.invalidNonVaultedItems)
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }),
    [i18n.resolvedLanguage],
  )

  useEffect(() => {
    return application.items.streamItems(ContentType.TYPES.Any, () => {
      setErroredItems(application.items.invalidNonVaultedItems)
    })
  }, [application])

  const displayDate = (date: Date | undefined) => {
    return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : '—'
  }

  const deleteItem = async (item: EncryptedItemInterface): Promise<void> => {
    return deleteItems([item])
  }

  const deleteItems = async (items: EncryptedItemInterface[]): Promise<void> => {
    const count = items.length
    const confirmed = await confirmDialog({
      text: () => i18n.t('settings:undecryptedItemsDeleteConfirm', { count }),
      confirmButtonText: () => i18n.t('common:delete'),
      confirmButtonStyle: 'danger',
    })
    if (!confirmed) {
      return
    }

    void application.mutator.deleteItems(items).then(() => {
      void application.sync.sync()
    })

    setErroredItems(application.items.invalidItems)
  }

  const attemptDecryption = (item: EncryptedItemInterface): void => {
    const errorOrTrue = application.canAttemptDecryptionOfItem(item)

    if (errorOrTrue instanceof ClientDisplayableError) {
      const keyId = item.payload.items_key_id
      if (keyId) {
        const key = escapeHtmlString(keyId)
        void alertDialog({ text: () => i18n.t('settings:undecryptedItemsMissingKey', { key }) })
      } else {
        void alertDialog({ text: () => i18n.t('settings:undecryptedItemsUnrecoverable') })
      }

      return
    }

    application.presentKeyRecoveryWizard()
  }

  if (erroredItems.length === 0) {
    return null
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title className="flex flex-row items-center gap-2">
          <ErrorCircle />
          {t('undecryptedItemsTitle')}
        </Title>
        <Text>{t('undecryptedItemsCount', { count: erroredItems.length })}</Text>
        <div className="flex">
          <Button
            className="mt-3 mr-2 min-w-20"
            label={t('undecryptedItemsExportAll')}
            onClick={() => {
              const fileName = `${sanitizeFileName(t('undecryptedItemsExportName'))}.txt`
              void application.archiveService.downloadEncryptedItems(erroredItems, fileName)
            }}
          />
          <Button
            className="mt-3 mr-2 min-w-20"
            colorStyle="danger"
            label={t('undecryptedItemsDeleteAll')}
            onClick={() => {
              void deleteItems(erroredItems)
            }}
          />
        </div>
        <HorizontalSeparator classes="mt-2.5 mb-3" />

        {erroredItems.map((item, index) => {
          return (
            <Fragment key={item.uuid}>
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <Subtitle>
                    {translatedContentTypeLabel(item.content_type, t) ??
                      t('undecryptedItemsUnknownType', { type: item.content_type })}
                  </Subtitle>
                  <Text>{t('undecryptedItemsId', { id: item.uuid })}</Text>
                  <Text>{t('undecryptedItemsCreated', { date: displayDate(item.created_at) })}</Text>
                  <Text>{t('undecryptedItemsModified', { date: displayDate(item.serverUpdatedAt) })}</Text>
                  <div className="flex">
                    <Button
                      className="mt-3 mr-2 min-w-20"
                      label={t('undecryptedItemsAttempt')}
                      onClick={() => {
                        attemptDecryption(item)
                      }}
                    />
                    <Button
                      className="mt-3 mr-2 min-w-20"
                      label={t('common:export')}
                      onClick={() => {
                        void application.archiveService.downloadEncryptedItem(item)
                      }}
                    />
                    <Button
                      className="mt-3 mr-2 min-w-20"
                      colorStyle="danger"
                      label={t('common:delete')}
                      onClick={() => {
                        void deleteItem(item)
                      }}
                    />
                  </div>
                </div>
              </div>
              {index < erroredItems.length - 1 && <HorizontalSeparator classes="mt-2.5 mb-3" />}
            </Fragment>
          )
        })}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ErroredItems)
