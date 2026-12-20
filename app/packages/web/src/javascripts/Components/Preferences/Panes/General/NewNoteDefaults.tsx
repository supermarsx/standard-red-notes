import { isStructuredNoteEditor } from '@/Constants/StructuredNoteEditors'
import { visibleDefaultEditor } from '@/Utils/noteTypeVisibility'
import { useEditorBehavior } from '@/View/editorBehavior'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { Subtitle, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { ChangeEventHandler, useCallback, useEffect, useRef, useState } from 'react'
import { useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { useApplication } from '@/Components/ApplicationProvider'
import { EditorOption, getDropdownItemsForAllEditors, groupEditorDropdownItems } from '@/Utils/DropdownItemsForEditors'
import {
  FeatureStatus,
  NativeFeatureIdentifier,
  NewNoteTitleFormat,
  PrefDefaults,
  PrefKey,
  Uuid,
  classNames,
} from '@standardrednotes/snjs'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { noteTitleFormatOptions } from '@/Components/ContentListView/Header/NoteTitleFormatOptions'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import { getDayjsFormattedString } from '@/Utils/GetDayjsFormattedString'

const PrefChangeDebounceTimeInMs = 25
const HelpPageUrl = 'https://day.js.org/docs/en/display/format#list-of-all-available-formats'

const NewNoteDefaults = () => {
  const application = useApplication()
  const { t, copy } = useNoteTypePickerCopy()
  const premiumModal = usePremiumModal()
  const { showLegacyNoteTypes } = useEditorBehavior(application)

  const [editorItems, setEditorItems] = useState<EditorOption[]>([])
  useEffect(() => {
    setEditorItems(getDropdownItemsForAllEditors(application, showLegacyNoteTypes, copy))
  }, [application, showLegacyNoteTypes, copy])

  const [defaultEditorIdentifier, setDefaultEditorIdentifier] = useState<string>(
    NativeFeatureIdentifier.TYPES.PlainEditor,
  )
  const [newNoteTitleFormat, setNewNoteTitleFormat] = useState<NewNoteTitleFormat>(
    NewNoteTitleFormat.CurrentDateAndTime,
  )
  const [customNoteTitleFormat, setCustomNoteTitleFormat] = useState('')

  const reloadPreferences = useCallback(() => {
    const globalDefault = visibleDefaultEditor(application, undefined, undefined, showLegacyNoteTypes)
    setDefaultEditorIdentifier(globalDefault)

    setNewNoteTitleFormat(
      application.getPreference(PrefKey.NewNoteTitleFormat, PrefDefaults[PrefKey.NewNoteTitleFormat]),
    )

    setCustomNoteTitleFormat(
      application.getPreference(PrefKey.CustomNoteTitleFormat, PrefDefaults[PrefKey.CustomNoteTitleFormat]),
    )
  }, [application, showLegacyNoteTypes])

  useEffect(() => {
    void reloadPreferences()
  }, [reloadPreferences])

  const selectEditorForNewNoteDefault = useCallback(
    (value: EditorOption['value']) => {
      if (!editorItems.some((item) => item.value === value)) {
        return
      }
      const structured = isStructuredNoteEditor(value)
      let identifier: NativeFeatureIdentifier | Uuid | undefined = undefined

      const feature = NativeFeatureIdentifier.create(value)
      if (!feature.isFailed()) {
        identifier = feature.getValue()
      } else if (!structured) {
        const thirdPartyEditor = application.componentManager.findComponentWithPackageIdentifier(value)
        if (thirdPartyEditor) {
          identifier = Uuid.create(thirdPartyEditor.uuid).getValue()
        }
      }

      if (!identifier && !structured) {
        return
      }

      if (identifier && application.features.getFeatureStatus(identifier) !== FeatureStatus.Entitled) {
        if (value === NativeFeatureIdentifier.TYPES.SuperEditor) {
          premiumModal.showSuperDemo()
          return
        }

        const editorItem = editorItems.find((item) => item.value === value)
        if (editorItem) {
          premiumModal.activate(editorItem.label)
        }
        return
      }
      setDefaultEditorIdentifier(value)

      void application.setPreference(PrefKey.DefaultEditorIdentifier, value)
    },
    [application, editorItems, premiumModal],
  )

  const setNewNoteTitleFormatChange = useCallback(
    (value: string) => {
      setNewNoteTitleFormat(value as NewNoteTitleFormat)
      void application.setPreference(PrefKey.NewNoteTitleFormat, value as NewNoteTitleFormat)
    },
    [application],
  )

  const debounceTimeoutRef = useRef<number | undefined>(undefined)

  const handleCustomFormatInputChange: ChangeEventHandler<HTMLInputElement> = (event) => {
    const newFormat = event.currentTarget.value
    setCustomNoteTitleFormat(newFormat)

    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current)
    }

    debounceTimeoutRef.current = window.setTimeout(async () => {
      void application.setPreference(PrefKey.CustomNoteTitleFormat, newFormat)
    }, PrefChangeDebounceTimeInMs)
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('newNoteDefaults')}</Title>
        <div className="mt-2">
          <div>
            <Subtitle>{t('noteType')}</Subtitle>
            <div className="mt-2">
              <Dropdown
                label={t('selectDefaultNoteType')}
                groups={groupEditorDropdownItems(editorItems, t)}
                value={defaultEditorIdentifier}
                onChange={(value) => selectEditorForNewNoteDefault(value as EditorOption['value'])}
              />
            </div>
          </div>
          <HorizontalSeparator classes="my-4" />
          <div>
            <Subtitle>{t('titleFormat')}</Subtitle>
            <div className="mt-2">
              <Dropdown
                label={t('selectTitleFormat')}
                items={noteTitleFormatOptions(copy)}
                value={newNoteTitleFormat}
                onChange={setNewNoteTitleFormatChange}
              />
            </div>
            {newNoteTitleFormat === NewNoteTitleFormat.CustomFormat && (
              <div className="mt-2">
                <div className="mt-2">
                  <input
                    className={classNames(
                      'border-passive-3 bg-default md:translucent-ui:bg-transparent w-full min-w-55 rounded border border-solid px-2 py-1.5 text-base md:w-auto lg:text-sm',
                      'focus-within:ring-info focus-within:ring-2',
                    )}
                    placeholder={t('customFormatPlaceholder')}
                    value={customNoteTitleFormat}
                    onChange={handleCustomFormatInputChange}
                    spellCheck={false}
                  />
                </div>
                <div className="text-neutral mt-3">
                  <span className="font-bold">{t('preview')}</span>
                  <ErrorBoundary>
                    <em>{getDayjsFormattedString(undefined, customNoteTitleFormat)}</em>
                  </ErrorBoundary>
                </div>
                <div className="text-neutral mt-2">
                  <a
                    className="underline"
                    href={HelpPageUrl}
                    rel="noreferrer"
                    target="_blank"
                    onClick={(event) => {
                      if (application.isNativeMobileWeb()) {
                        event.preventDefault()
                        application.mobileDevice.openUrl(HelpPageUrl)
                      }
                    }}
                  >
                    {t('common:options')}
                  </a>
                  {t('useBracketsToEscape')}
                  <code>[]</code>
                  {t('toEscapeFormatting')}
                </div>
              </div>
            )}
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default NewNoteDefaults
