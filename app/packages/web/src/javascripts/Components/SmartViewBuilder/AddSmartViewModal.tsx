import { useTranslation } from 'react-i18next'
import CompoundPredicateBuilder from '@/Components/SmartViewBuilder/CompoundPredicateBuilder'
import Icon from '@/Components/Icon/Icon'
import IconPicker from '@/Components/Icon/IconPicker'
import Popover from '@/Components/Popover/Popover'
import Spinner from '@/Components/Spinner/Spinner'
import { Platform, SmartViewDefaultIconName, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AddSmartViewModalController } from './AddSmartViewModalController'
import { getPredicatePresets } from './PredicateGuidance'
import QuickStartTemplates from './QuickStartTemplates'
import LiveMatchPreview from './LiveMatchPreview'
import TabPanel from '../Tabs/TabPanel'
import { useTabState } from '../Tabs/useTabState'
import TabsContainer from '../Tabs/TabsContainer'
import CopyableCodeBlock from '../Shared/CopyableCodeBlock'
import { classNames } from '@standardrednotes/utils'
import Modal, { ModalAction } from '../Modal/Modal'
import { Disclosure, DisclosureContent, useDisclosureStore } from '@ariakit/react'

type Props = {
  controller: AddSmartViewModalController
  platform: Platform
}

const ConflictedNotesExampleCode = `{
  "keypath": "content.conflict_of.length",
  "operator": ">",
  "value": 0
}`

const ComplexCompoundExampleCode = `{
  "operator": "and",
  "value": [
    {
      "operator": "not",
      "value": {
        "keypath": "tags",
        "operator": "includes",
        "value": {
          "keypath": "title",
          "operator": "=",
          "value": "completed"
        }
      }
    },
    {
      "keypath": "tags",
      "operator": "includes",
      "value": {
        "keypath": "title",
        "operator": "=",
        "value": "todo"
      }
    }
  ]
}
`

const AddSmartViewModal = ({ controller, platform }: Props) => {
  const { t } = useTranslation('notes')
  const {
    isSaving,
    title,
    setTitle,
    icon,
    setIcon,
    closeModal,
    saveCurrentSmartView,
    predicateController,
    customPredicateJson,
    setCustomPredicateJson,
    isCustomJsonValidPredicate,
    validateAndPrettifyCustomPredicate,
    customPredicateValidationErrorKey,
    insertPreset,
  } = controller

  const presets = useMemo(() => getPredicatePresets(), [])

  const titleInputRef = useRef<HTMLInputElement>(null)
  const customJsonInputRef = useRef<HTMLTextAreaElement>(null)

  const [shouldShowIconPicker, setShouldShowIconPicker] = useState(false)
  const iconPickerButtonRef = useRef<HTMLButtonElement>(null)

  const jsonExamplesDisclosure = useDisclosureStore()
  const showingJsonExamples = jsonExamplesDisclosure.useState('open')

  const toggleIconPicker = () => {
    setShouldShowIconPicker((shouldShow) => !shouldShow)
  }

  const tabState = useTabState({
    defaultTab: 'builder',
  })

  const save = useCallback(() => {
    if (!title.length) {
      titleInputRef.current?.focus()
      return
    }

    if (tabState.activeTab === 'custom' && !isCustomJsonValidPredicate) {
      validateAndPrettifyCustomPredicate()
      return
    }

    void saveCurrentSmartView(tabState.activeTab === 'custom' ? 'custom' : 'builder')
  }, [
    isCustomJsonValidPredicate,
    saveCurrentSmartView,
    tabState.activeTab,
    title.length,
    validateAndPrettifyCustomPredicate,
  ])

  const canSave = tabState.activeTab === 'builder' || isCustomJsonValidPredicate

  useEffect(() => {
    if (!customJsonInputRef.current) {
      return
    }

    if (tabState.activeTab === 'custom' && isCustomJsonValidPredicate === false) {
      customJsonInputRef.current.focus()
    }
  }, [isCustomJsonValidPredicate, tabState.activeTab])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:cancel'),
        onClick: closeModal,
        disabled: isSaving,
        type: 'cancel',
        mobileSlot: 'left',
      },
      {
        label: isSaving ? <Spinner className="h-4.5 w-4.5" /> : canSave ? t('common:save') : t('smartViewValidate'),
        onClick: save,
        disabled: isSaving,
        mobileSlot: 'right',
        type: 'primary',
      },
    ],
    [canSave, closeModal, isSaving, save, t],
  )

  return (
    <Modal title={t('navigation:createNewSmartView')} close={closeModal} actions={modalActions}>
      <div className="px-4 py-4">
        <div className="flex h-full flex-col gap-4">
          <div className="flex items-center gap-2.5">
            <label htmlFor="smart-view-title" className="text-sm font-semibold">
              {t('title')}
            </label>
            <input
              className="border-border bg-default md:translucent-ui:bg-transparent rounded border px-2 py-1"
              id="smart-view-title"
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
                    setIcon(value ?? SmartViewDefaultIconName)
                    toggleIconPicker()
                  }}
                  platform={platform}
                  useIconGrid={true}
                />
              </div>
            </Popover>
          </div>
          <div className="flex flex-grow flex-col gap-2.5">
            <div className="text-sm font-semibold">{t('smartViewRule')}</div>
            <TabsContainer
              className="flex flex-grow flex-col"
              tabs={[
                {
                  id: 'builder',
                  title: t('smartViewBuilder'),
                },
                {
                  id: 'custom',
                  title: t('smartViewCustom'),
                },
              ]}
              state={tabState}
            >
              <TabPanel state={tabState} id="builder" className="flex flex-col gap-2.5 p-4">
                <QuickStartTemplates controller={controller} />
                <CompoundPredicateBuilder controller={predicateController} />
                <LiveMatchPreview controller={controller} />
              </TabPanel>
              <TabPanel state={tabState} id="custom" className="flex flex-grow flex-col">
                <textarea
                  className="bg-default h-full min-h-[10rem] w-full flex-grow resize-none px-2.5 py-1.5 font-mono text-sm"
                  value={customPredicateJson ?? ''}
                  onChange={(event) => {
                    setCustomPredicateJson(event.target.value)
                  }}
                  spellCheck={false}
                  ref={customJsonInputRef}
                  aria-label={t('smartViewJsonLabel')}
                  aria-invalid={isCustomJsonValidPredicate === false}
                  aria-describedby="custom-predicate-validation"
                />
                <div
                  id="custom-predicate-validation"
                  aria-live="polite"
                  className="border-border border-t px-2.5 py-1.5 text-sm"
                >
                  {isCustomJsonValidPredicate === false && (
                    <div className="text-danger flex items-start gap-1.5">
                      <Icon type="warning" className="mt-0.5 flex-shrink-0" size="small" />
                      <span>{t(customPredicateValidationErrorKey ?? 'smartViewErrorParse')}</span>
                    </div>
                  )}
                  {customPredicateJson && isCustomJsonValidPredicate === true && (
                    <div className="text-success flex items-center gap-1.5">
                      <Icon type="check-circle-filled" className="flex-shrink-0" size="small" />
                      <span>{t('smartViewValid')}</span>
                    </div>
                  )}
                  {!customPredicateJson && <span className="text-passive-0">{t('smartViewPasteHint')}</span>}
                </div>
              </TabPanel>
            </TabsContainer>
            {tabState.activeTab === 'custom' && (
              <>
                <div className="border-info-backdrop bg-info-backdrop flex flex-col gap-1.5 rounded-md border-2 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Icon type="info" className="text-info flex-shrink-0" size="small" />
                    <div className="text-sm font-semibold">{t('smartViewWhatIs')}</div>
                  </div>
                  <div className="text-passive-0 text-sm">{t('smartViewExplanation')}</div>
                </div>

                <div className="border-border flex flex-col gap-2 rounded-md border px-4 py-3">
                  <div className="text-sm font-semibold">{t('smartViewInsert')}</div>
                  <div className="flex flex-wrap gap-2">
                    {presets.map((preset) => (
                      <button
                        key={preset.labelKey}
                        type="button"
                        title={t(preset.descriptionKey)}
                        className="border-border bg-default hover:bg-contrast focus:bg-contrast flex items-center gap-1.5 rounded border px-2.5 py-1 text-sm"
                        onClick={() => {
                          insertPreset(preset)
                          customJsonInputRef.current?.focus()
                        }}
                      >
                        <Icon type="add" size="small" className="flex-shrink-0" />
                        <span>{t(preset.labelKey, { topic: preset.topic })}</span>
                      </button>
                    ))}
                  </div>
                  <div className="text-passive-1 text-xs">{t('smartViewInsertHint')}</div>
                </div>

                <div className="border-info-backdrop bg-info-backdrop flex flex-col gap-1.5 rounded-md border-2 px-4 py-3">
                  <Disclosure
                    store={jsonExamplesDisclosure}
                    className="flex items-center justify-between focus:shadow-none focus:outline-none"
                  >
                    <div className="text-sm font-semibold">{t('smartViewAdvancedExamples')}</div>
                    <Icon type={showingJsonExamples ? 'chevron-up' : 'chevron-down'} />
                  </Disclosure>
                  <DisclosureContent
                    store={jsonExamplesDisclosure}
                    className={classNames(showingJsonExamples && 'flex', 'flex-col gap-2.5')}
                  >
                    <div className="text-sm font-medium">{t('smartViewConflictExample')}</div>
                    <CopyableCodeBlock code={ConflictedNotesExampleCode} />
                    <div className="text-sm font-medium">{t('smartViewTopicExample')}</div>
                    <CopyableCodeBlock code={ComplexCompoundExampleCode} />
                  </DisclosureContent>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default observer(AddSmartViewModal)
