import { isStructuredNoteEditor } from '@/Constants/StructuredNoteEditors'
import { visibleDefaultEditor } from '@/Utils/noteTypeVisibility'
import { useEditorBehavior } from '@/View/editorBehavior'
import {
  NativeFeatureIdentifier,
  NewNoteTitleFormat,
  PrefKey,
  TagPreferences,
  isSmartView,
  isSystemView,
  SystemViewId,
  PrefDefaults,
  FeatureStatus,
  Uuid,
} from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { ChangeEventHandler, FunctionComponent, useCallback, useEffect, useRef, useState } from 'react'
import { useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { WebApplication } from '@/Application/WebApplication'
import { AnyTag } from '@/Controllers/Navigation/AnyTagType'
import { PreferenceMode } from './PreferenceMode'
import { EditorOption, getDropdownItemsForAllEditors, groupEditorDropdownItems } from '@/Utils/DropdownItemsForEditors'
import { classNames } from '@standardrednotes/utils'
import { noteTitleFormatOptions } from './NoteTitleFormatOptions'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { getDayjsFormattedString } from '@/Utils/GetDayjsFormattedString'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'

const PrefChangeDebounceTimeInMs = 25

const HelpPageUrl = 'https://day.js.org/docs/en/display/format#list-of-all-available-formats'

type Props = {
  application: WebApplication
  selectedTag: AnyTag
  mode: PreferenceMode
  changePreferencesCallback: (properties: Partial<TagPreferences>) => Promise<void>
  disabled?: boolean
}

function CustomNoteTitleFormatPreview({ format }: { format: string }) {
  return <em>{getDayjsFormattedString(undefined, format)}</em>
}

const NewNotePreferences: FunctionComponent<Props> = ({
  application,
  selectedTag,
  mode,
  changePreferencesCallback,
  disabled,
}: Props) => {
  const { t, copy } = useNoteTypePickerCopy()
  const premiumModal = usePremiumModal()
  const { showLegacyNoteTypes } = useEditorBehavior(application)

  const isSystemTag = isSmartView(selectedTag) && isSystemView(selectedTag)
  const selectedTagPreferences = isSystemTag
    ? application.getPreference(PrefKey.SystemViewPreferences)?.[selectedTag.uuid as SystemViewId]
    : selectedTag.preferences

  const [editorItems, setEditorItems] = useState<EditorOption[]>([])
  const [defaultEditorIdentifier, setDefaultEditorIdentifier] = useState<string>(
    NativeFeatureIdentifier.TYPES.PlainEditor,
  )
  const [newNoteTitleFormat, setNewNoteTitleFormat] = useState<NewNoteTitleFormat>(
    NewNoteTitleFormat.CurrentDateAndTime,
  )
  const [customNoteTitleFormat, setCustomNoteTitleFormat] = useState('')

  const reloadPreferences = useCallback(() => {
    setDefaultEditorIdentifier(
      visibleDefaultEditor(
        application,
        undefined,
        mode === 'tag' ? selectedTagPreferences?.editorIdentifier : undefined,
        showLegacyNoteTypes,
      ),
    )

    if (mode === 'tag' && selectedTagPreferences?.newNoteTitleFormat) {
      setNewNoteTitleFormat(selectedTagPreferences?.newNoteTitleFormat)
    } else {
      setNewNoteTitleFormat(
        application.getPreference(PrefKey.NewNoteTitleFormat, PrefDefaults[PrefKey.NewNoteTitleFormat]),
      )
    }
  }, [
    mode,
    selectedTagPreferences?.editorIdentifier,
    selectedTagPreferences?.newNoteTitleFormat,
    showLegacyNoteTypes,
    application,
  ])

  useEffect(() => {
    if (mode === 'tag' && selectedTagPreferences?.customNoteTitleFormat) {
      setCustomNoteTitleFormat(selectedTagPreferences?.customNoteTitleFormat)
    } else {
      setCustomNoteTitleFormat(
        application.getPreference(PrefKey.CustomNoteTitleFormat, PrefDefaults[PrefKey.CustomNoteTitleFormat]),
      )
    }
  }, [application, mode, selectedTag, selectedTagPreferences?.customNoteTitleFormat])

  useEffect(() => {
    void reloadPreferences()
  }, [reloadPreferences])

  const setNewNoteTitleFormatChange = (value: string) => {
    setNewNoteTitleFormat(value as NewNoteTitleFormat)
    if (mode === 'global') {
      void application.setPreference(PrefKey.NewNoteTitleFormat, value as NewNoteTitleFormat)
    } else {
      void changePreferencesCallback({ newNoteTitleFormat: value as NewNoteTitleFormat })
    }
  }

  useEffect(() => {
    setEditorItems(getDropdownItemsForAllEditors(application, showLegacyNoteTypes, copy))
  }, [application, showLegacyNoteTypes, copy])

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
        const editorItem = editorItems.find((item) => item.value === value)
        if (editorItem) {
          premiumModal.activate(editorItem.label)
        }
        return
      }
      setDefaultEditorIdentifier(value)

      if (mode === 'global') {
        void application.setPreference(PrefKey.DefaultEditorIdentifier, value)
      } else {
        void changePreferencesCallback({ editorIdentifier: value })
      }
    },
    [application, mode, editorItems, premiumModal, changePreferencesCallback],
  )

  const debounceTimeoutRef = useRef<number | undefined>(undefined)

  const handleCustomFormatInputChange: ChangeEventHandler<HTMLInputElement> = (event) => {
    const newFormat = event.currentTarget.value
    setCustomNoteTitleFormat(newFormat)

    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current)
    }

    debounceTimeoutRef.current = window.setTimeout(async () => {
      if (mode === 'tag') {
        void changePreferencesCallback({ customNoteTitleFormat: newFormat })
      } else {
        void application.setPreference(PrefKey.CustomNoteTitleFormat, newFormat)
      }
    }, PrefChangeDebounceTimeInMs)
  }

  return (
    <div className="px-3 py-3">
      <div>
        <div className="text-mobile-menu-item md:text-menu-item">{t('noteType')}</div>
        <div className="mt-2">
          <Dropdown
            disabled={disabled}
            fullWidth={true}
            label={t('selectDefaultNoteType')}
            groups={groupEditorDropdownItems(editorItems, t)}
            value={defaultEditorIdentifier}
            onChange={(value) => selectEditorForNewNoteDefault(value as EditorOption['value'])}
          />
        </div>
      </div>
      <div>
        <div className="text-mobile-menu-item md:text-menu-item mt-3">{t('titleFormat')}</div>
        <div className="mt-2">
          <Dropdown
            disabled={disabled}
            fullWidth={true}
            label={t('selectTitleFormat')}
            items={noteTitleFormatOptions(copy)}
            value={newNoteTitleFormat}
            onChange={setNewNoteTitleFormatChange}
          />
        </div>
      </div>
      {newNoteTitleFormat === NewNoteTitleFormat.CustomFormat && (
        <div className="mt-2">
          <div className="mt-2">
            <input
              disabled={disabled}
              className={classNames(
                'border-passive-3 bg-default md:translucent-ui:bg-transparent w-full min-w-55 rounded border border-solid px-2 py-1.5 text-sm',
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
              <CustomNoteTitleFormatPreview format={customNoteTitleFormat} />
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
  )
}

export default observer(NewNotePreferences)
