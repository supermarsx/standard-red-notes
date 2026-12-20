import Icon from '@/Components/Icon/Icon'
import IconPicker from '@/Components/Icon/IconPicker'
import Popover from '@/Components/Popover/Popover'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import Spinner from '@/Components/Spinner/Spinner'
import { Platform, SmartViewDefaultIconName, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EditSmartViewModalController } from './EditSmartViewModalController'

type Props = {
  controller: EditSmartViewModalController
  platform: Platform
}

const EditSmartViewModal = ({ controller, platform }: Props) => {
  const { t } = useTranslation('notes')
  const {
    view,
    title,
    setTitle,
    predicateJson,
    setPredicateJson,
    isPredicateJsonValid,
    setIsPredicateJsonValid,
    icon,
    setIcon,
    save,
    isSaving,
    closeDialog,
    deleteView,
  } = controller

  const titleInputRef = useRef<HTMLInputElement>(null)
  const predicateJsonInputRef = useRef<HTMLTextAreaElement>(null)
  const titleId = useId()
  const predicateId = useId()
  const validationId = useId()

  const [shouldShowIconPicker, setShouldShowIconPicker] = useState(false)
  const iconPickerButtonRef = useRef<HTMLButtonElement>(null)

  const toggleIconPicker = useCallback(() => {
    setShouldShowIconPicker((shouldShow) => !shouldShow)
  }, [])

  const saveSmartView = useCallback(async () => {
    if (!title.length) {
      titleInputRef.current?.focus()
      return
    }

    void save()
  }, [save, title.length])

  useEffect(() => {
    if (!predicateJsonInputRef.current) {
      return
    }

    if (isPredicateJsonValid === false) {
      predicateJsonInputRef.current.focus()
    }
  }, [isPredicateJsonValid])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:delete'),
        onClick: deleteView,
        disabled: isSaving,
        type: 'destructive',
      },
      {
        label: t('common:cancel'),
        onClick: closeDialog,
        disabled: isSaving,
        type: 'cancel',
        mobileSlot: 'left',
      },
      {
        label: isSaving ? <Spinner className="h-4.5 w-4.5" /> : t('common:save'),
        onClick: saveSmartView,
        disabled: isSaving,
        type: 'primary',
        mobileSlot: 'right',
      },
    ],
    [closeDialog, deleteView, isSaving, saveSmartView, t],
  )

  if (!view) {
    return null
  }

  return (
    <Modal title={t('smartViewEditTitle', { title: view.title })} close={closeDialog} actions={modalActions}>
      <div className="px-4 py-4">
        <div className="flex h-full flex-col gap-4">
          <div className="flex items-center gap-2.5">
            <label htmlFor={titleId} className="text-sm font-semibold">
              {t('title')}
            </label>
            <input
              id={titleId}
              className="border-border bg-default md:translucent-ui:bg-transparent rounded border px-2 py-1"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
              }}
              ref={titleInputRef}
            />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="text-sm font-semibold">{t('smartViewIcon')}</div>
            <button
              type="button"
              className="border-border rounded border p-2"
              aria-label={t('smartViewChooseIcon')}
              onClick={toggleIconPicker}
              ref={iconPickerButtonRef}
            >
              <Icon type={icon || SmartViewDefaultIconName} />
            </button>
            <Popover
              title={t('smartViewChooseIcon')}
              open={shouldShowIconPicker}
              anchorElement={iconPickerButtonRef}
              togglePopover={toggleIconPicker}
              align="start"
              overrideZIndex="z-modal"
            >
              <div className="p-2">
                <IconPicker
                  selectedValue={icon || SmartViewDefaultIconName}
                  onIconChange={(value?: VectorIconNameOrEmoji) => {
                    setIcon(value || SmartViewDefaultIconName)
                    toggleIconPicker()
                  }}
                  platform={platform}
                  useIconGrid={true}
                />
              </div>
            </Popover>
          </div>
          <div className="flex flex-grow flex-col gap-2.5">
            <label htmlFor={predicateId} className="text-sm font-semibold">
              {t('smartViewJsonLabel')}
            </label>
            <div className="border-border flex flex-grow flex-col overflow-hidden rounded-md border">
              <textarea
                id={predicateId}
                aria-invalid={!isPredicateJsonValid}
                aria-describedby={isPredicateJsonValid ? undefined : validationId}
                dir="ltr"
                className="bg-default md:translucent-ui:bg-transparent h-full min-h-[10rem] w-full flex-grow resize-none px-2.5 py-1.5 font-mono text-sm"
                value={predicateJson}
                onChange={(event) => {
                  setPredicateJson(event.target.value)
                  setIsPredicateJsonValid(true)
                }}
                spellCheck={false}
                ref={predicateJsonInputRef}
              />
              {!isPredicateJsonValid && (
                <div
                  id={validationId}
                  role="status"
                  className="border-border text-danger border-t px-2.5 py-1.5 text-sm"
                >
                  {t('smartViewErrorParse')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default observer(EditSmartViewModal)
