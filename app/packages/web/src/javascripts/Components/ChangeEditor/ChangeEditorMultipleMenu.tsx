import { getNoteTypePickerMetadata, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { useEditorBehavior } from '@/View/editorBehavior'
import { isLegacyNoteEditor } from '@/Utils/noteTypeVisibility'
import { WebApplication } from '@/Application/WebApplication'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { createEditorMenuGroups } from '@/Utils/createEditorMenuGroups'
import { getIconAndTintForNoteType } from '@/Utils/Items/Icons/getIconAndTintForNoteType'
import {
  UIFeature,
  EditorFeatureDescription,
  IframeComponentFeatureDescription,
  NoteMutator,
  NoteType,
  SNNote,
  NativeFeatureIdentifier,
} from '@standardnotes/snjs'
import { useCallback, useMemo, useState } from 'react'
import Icon from '../Icon/Icon'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import { EditorMenuItem } from '../NotesOptions/EditorMenuItem'
import { SuperNoteImporter } from '../SuperEditor/SuperNoteImporter'
import { Pill } from '../Preferences/PreferencesComponents/Content'
import ModalOverlay from '../Modal/ModalOverlay'
import MenuSection from '../Menu/MenuSection'

type Props = {
  application: WebApplication
  notes: SNNote[]
  setDisableClickOutside: (value: boolean) => void
}

const ChangeEditorMultipleMenu = ({ application, notes, setDisableClickOutside }: Props) => {
  const { showLegacyNoteTypes } = useEditorBehavior(application)
  const { t, copy } = useNoteTypePickerCopy()
  const premiumModal = usePremiumModal()

  const [itemToBeSelected, setItemToBeSelected] = useState<EditorMenuItem | undefined>()
  const [confirmationQueue, setConfirmationQueue] = useState<SNNote[]>([])

  const hasSelectedLockedNotes = useMemo(() => notes.some((note) => note.locked), [notes])

  const groups = useMemo(
    () => createEditorMenuGroups(application, showLegacyNoteTypes),
    [application, showLegacyNoteTypes],
  )

  const selectComponent = useCallback(
    async (uiFeature: UIFeature<EditorFeatureDescription | IframeComponentFeatureDescription>, note: SNNote) => {
      if (uiFeature.isComponent && uiFeature.asComponent.conflictOf) {
        void application.changeAndSaveItem.execute(uiFeature.asComponent, (mutator) => {
          mutator.conflictOf = undefined
        })
      }

      await application.changeAndSaveItem.execute(note, (mutator) => {
        const noteMutator = mutator as NoteMutator
        noteMutator.noteType = uiFeature.noteType
        noteMutator.editorIdentifier = uiFeature.featureIdentifier
      })
    },
    [application],
  )

  const handleMenuSelection = useCallback(
    async (itemToBeSelected: EditorMenuItem) => {
      if (!itemToBeSelected.isEntitled) {
        if (itemToBeSelected.uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.SuperEditor) {
          premiumModal.showSuperDemo()
          return
        }

        premiumModal.activate(
          getNoteTypePickerMetadata(
            itemToBeSelected.uiFeature.featureIdentifier,
            { label: itemToBeSelected.uiFeature.displayName },
            copy,
          ).label,
        )
        return
      }

      if (hasSelectedLockedNotes) {
        void application.alerts.alert(copy('noteTypePickerLocked'))
        return
      }

      if (itemToBeSelected.uiFeature.noteType === NoteType.Super) {
        setDisableClickOutside(true)
        setItemToBeSelected(itemToBeSelected)
        setConfirmationQueue(notes)
        return
      }

      const changeRequiresConfirmation = notes.some((note) => {
        const editorForNote = application.componentManager.editorForNote(note)
        return application.componentManager.doesEditorChangeRequireAlert(editorForNote, itemToBeSelected.uiFeature)
      })

      if (changeRequiresConfirmation) {
        const canChange = await application.alerts.confirm(
          copy('noteTypePickerFormatWarning'),
          copy('noteTypePickerConfirmTitle'),
          copy('noteTypePickerConfirmAction'),
        )
        if (!canChange) {
          return
        }
      }

      for (const note of notes) {
        void selectComponent(itemToBeSelected.uiFeature, note)
      }
    },
    [
      application.alerts,
      application.componentManager,
      hasSelectedLockedNotes,
      notes,
      premiumModal,
      selectComponent,
      setDisableClickOutside,
      copy,
    ],
  )

  const showSuperImporter = itemToBeSelected?.uiFeature.noteType === NoteType.Super && confirmationQueue.length > 0

  const closeCurrentSuperNoteImporter = useCallback(() => {
    const remainingNotes = confirmationQueue.slice(1)

    if (remainingNotes.length === 0) {
      setItemToBeSelected(undefined)
      setConfirmationQueue([])
      setDisableClickOutside(false)
      return
    }

    setConfirmationQueue(remainingNotes)
  }, [confirmationQueue, setDisableClickOutside])

  const handleSuperNoteConversionCompletion = useCallback(() => {
    if (!itemToBeSelected) {
      return
    }

    void selectComponent(itemToBeSelected.uiFeature, confirmationQueue[0])

    closeCurrentSuperNoteImporter()
  }, [closeCurrentSuperNoteImporter, confirmationQueue, itemToBeSelected, selectComponent])

  return (
    <>
      <Menu a11yLabel={t('changeNoteType')}>
        {groups.map((group) => (
          <MenuSection key={group.id} title={t(group.labelKey)}>
            {group.items.map((item) => {
              const [icon, tint] = getIconAndTintForNoteType(item.uiFeature.noteType)
              const onClickEditorItem = () => {
                handleMenuSelection(item).catch(console.error)
              }
              return (
                <MenuItem
                  key={item.uiFeature.uniqueIdentifier.value}
                  onClick={onClickEditorItem}
                  className={'flex-row-reversed py-2'}
                >
                  <div className="flex flex-grow items-center justify-between">
                    <div className={'flex items-center'}>
                      <Icon type={icon} className={`me-2 shrink-0 text-accessory-tint-${tint}`} />
                      {
                        getNoteTypePickerMetadata(
                          item.uiFeature.featureIdentifier,
                          { label: item.uiFeature.displayName },
                          copy,
                        ).label
                      }
                      {isLegacyNoteEditor(item.uiFeature.featureIdentifier) && (
                        <Pill className="ms-1.5 px-1.5 py-0.5" style="info">
                          {t('legacyEditorBadge')}
                        </Pill>
                      )}
                    </div>
                  </div>
                </MenuItem>
              )
            })}
          </MenuSection>
        ))}
      </Menu>
      <ModalOverlay isOpen={showSuperImporter} close={closeCurrentSuperNoteImporter}>
        {confirmationQueue[0] && (
          <SuperNoteImporter
            note={confirmationQueue[0]}
            application={application}
            onComplete={handleSuperNoteConversionCompletion}
            closeDialog={closeCurrentSuperNoteImporter}
          />
        )}
      </ModalOverlay>
    </>
  )
}

export default ChangeEditorMultipleMenu
