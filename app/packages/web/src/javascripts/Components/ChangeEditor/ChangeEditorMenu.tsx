import {
  BaseEditorIdentifier,
  CalendarEditorIdentifier,
  CanvasEditorIdentifier,
  FlashcardsEditorIdentifier,
  isStructuredNoteEditor,
  JsSandboxEditorIdentifier,
  KanbanEditorIdentifier,
  MapEditorIdentifier,
  structuredNoteEditors,
  TimelineEditorIdentifier,
  WebSandboxEditorIdentifier,
  type StructuredNoteEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'
import {
  getNoteTypePickerMetadata,
  getStructuredNotePickerLabel,
  useNoteTypePickerCopy,
} from '@/Utils/noteTypePickerCopy'
import { useEditorBehavior } from '@/View/editorBehavior'
import { isLegacyNoteEditor } from '@/Utils/noteTypeVisibility'
import Icon from '@/Components/Icon/Icon'
import Menu from '@/Components/Menu/Menu'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { WebApplication } from '@/Application/WebApplication'
import {
  UIFeature,
  EditorFeatureDescription,
  NativeFeatureIdentifier,
  IframeComponentFeatureDescription,
  NoteMutator,
  NoteType,
  SNNote,
  ContentType,
  LocalPrefKey,
  PrefKey,
  PrefDefaults,
} from '@standardnotes/snjs'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { EditorMenuItem } from '@/Components/NotesOptions/EditorMenuItem'
import { createEditorMenuItems, getEditorMenuItemGroup } from '@/Utils/createEditorMenuGroups'
import { getEditorPickerGroupId, groupEditorChoices } from '@/Utils/editorPickerGroups'
import { getIconAndTintForNoteType } from '@/Utils/Items/Icons/getIconAndTintForNoteType'
import { reloadFont } from '../NoteView/FontFunctions'
import { SuperNoteImporter } from '../SuperEditor/SuperNoteImporter'
import MenuRadioButtonItem from '../Menu/MenuRadioButtonItem'
import { Pill } from '../Preferences/PreferencesComponents/Content'
import ModalOverlay from '../Modal/ModalOverlay'
import SuperNoteConverter from '../SuperEditor/SuperNoteConverter'
import MenuSection from '../Menu/MenuSection'
import {
  parseCanvasDocument,
  serializeCanvasDocument,
  createEmptyCanvasDocument,
} from '../NoteView/CanvasEditor/CanvasDocument'
import { parseBaseDocument, serializeBaseDocument, createEmptyBaseDocument } from '../NoteView/BaseEditor/BaseDocument'
import {
  parseSandboxDocument,
  serializeSandboxDocument,
  createJsSandboxStarter,
  createWebSandboxStarter,
} from '../NoteView/SandboxEditor/SandboxDocument'
import {
  parseCalendarDocument,
  serializeCalendarDocument,
  createEmptyCalendarDocument,
} from '../NoteView/CalendarEditor/CalendarDocument'
import {
  parseKanbanDocument,
  serializeKanbanDocument,
  createKanbanStarter,
} from '../NoteView/KanbanEditor/KanbanDocument'
import {
  parseTimelineDocument,
  serializeTimelineDocument,
  createEmptyTimelineDocument,
} from '../NoteView/TimelineEditor/TimelineDocument'
import {
  parseFlashcardsDocument,
  serializeFlashcardsDocument,
  createFlashcardsStarter,
} from '../NoteView/FlashcardsEditor/FlashcardsDocument'
import { parseMapDocument, serializeMapDocument } from '../NoteView/MapEditor/MapDocument'
import { createLocalizedMindMapStarter } from '../NoteView/MapEditor/MapStarterCopy'

type ChangeEditorMenuProps = {
  application: WebApplication
  closeMenu: () => void
  note: SNNote | undefined
  onSelect?: (component: UIFeature<EditorFeatureDescription | IframeComponentFeatureDescription>) => void
  setDisableClickOutside?: (value: boolean) => void
}

const ChangeEditorMenu: FunctionComponent<ChangeEditorMenuProps> = ({
  application,
  closeMenu,
  note,
  onSelect,
  setDisableClickOutside,
}) => {
  const { showLegacyNoteTypes } = useEditorBehavior(application)
  const { t, copy } = useNoteTypePickerCopy()
  const [editorItems, setEditorItems] = useState<EditorMenuItem[]>([])
  const [unableToFindEditor, setUnableToFindEditor] = useState(false)

  const reloadGroups = useCallback(() => {
    const items = createEditorMenuItems(application, showLegacyNoteTypes)
    setEditorItems(items)

    if (
      note?.editorIdentifier &&
      !isStructuredNoteEditor(note.editorIdentifier) &&
      (showLegacyNoteTypes || !isLegacyNoteEditor(note.editorIdentifier))
    ) {
      setUnableToFindEditor(!items.some((item) => item.uiFeature.featureIdentifier === note.editorIdentifier))
    } else {
      setUnableToFindEditor(false)
    }
  }, [application, note, showLegacyNoteTypes])

  useEffect(() => {
    return application.items.streamItems([ContentType.TYPES.Component], reloadGroups)
  }, [application, reloadGroups])

  useEffect(() => {
    reloadGroups()
  }, [reloadGroups])

  const [currentFeature, setCurrentFeature] =
    useState<UIFeature<EditorFeatureDescription | IframeComponentFeatureDescription>>()
  const [pendingConversionItem, setPendingConversionItem] = useState<EditorMenuItem | null>(null)

  const showSuperNoteImporter =
    !!pendingConversionItem &&
    note?.noteType !== NoteType.Super &&
    !!note?.text.length &&
    pendingConversionItem.uiFeature.noteType === NoteType.Super
  const showSuperNoteConverter =
    !!pendingConversionItem &&
    note?.noteType === NoteType.Super &&
    pendingConversionItem.uiFeature.noteType !== NoteType.Super

  useEffect(() => {
    if (note) {
      setCurrentFeature(application.componentManager.editorForNote(note))
    }
  }, [application, note])

  const premiumModal = usePremiumModal()

  const isSelected = useCallback(
    (item: EditorMenuItem) => {
      if (isStructuredNoteEditor(note?.editorIdentifier)) {
        return false
      }

      if (currentFeature) {
        return item.uiFeature.featureIdentifier === currentFeature.featureIdentifier
      }

      const itemNoteTypeIsSameAsCurrentNoteType = item.uiFeature.noteType === note?.noteType
      const noteDoesntHaveTypeAndItemIsPlain = !note?.noteType && item.uiFeature.noteType === NoteType.Plain
      const unknownNoteTypeAndItemIsPlain =
        note?.noteType === NoteType.Unknown && item.uiFeature.noteType === NoteType.Plain

      return itemNoteTypeIsSameAsCurrentNoteType || noteDoesntHaveTypeAndItemIsPlain || unknownNoteTypeAndItemIsPlain
    },
    [currentFeature, note],
  )

  const selectComponent = useCallback(
    async (uiFeature: UIFeature<EditorFeatureDescription | IframeComponentFeatureDescription>, note: SNNote) => {
      if (uiFeature.isComponent && uiFeature.asComponent.conflictOf) {
        void application.changeAndSaveItem.execute(uiFeature.asComponent, (mutator) => {
          mutator.conflictOf = undefined
        })
      }

      await application.itemListController.insertCurrentIfTemplate()

      await application.changeAndSaveItem.execute(note, (mutator) => {
        const noteMutator = mutator as NoteMutator
        noteMutator.noteType = uiFeature.noteType
        noteMutator.editorIdentifier = uiFeature.featureIdentifier
      })

      setCurrentFeature(application.componentManager.editorForNote(note))

      if (uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.PlainEditor) {
        reloadFont(
          application.preferences.getLocalValue(LocalPrefKey.EditorMonospaceEnabled),
          application.getPreference(PrefKey.EditorFontFamily, PrefDefaults[PrefKey.EditorFontFamily]),
        )
      }
    },
    [application],
  )

  const confirmReplacement = useCallback(
    (identifier: StructuredNoteEditorIdentifier) => {
      const type = getStructuredNotePickerLabel(identifier, copy)
      return application.alerts.confirm(
        copy('noteTypePickerReplaceWarning'),
        copy('noteTypePickerSwitchTitle', { type }),
        copy('noteTypePickerSwitchAction', { type }),
      )
    },
    [application.alerts, copy],
  )

  const selectCanvas = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-canvas content: only overwrite note.text with an empty
    // canvas when the existing text isn't already a recoverable canvas doc.
    const { recovered } = parseCanvasDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(CanvasEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = CanvasEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeCanvasDocument(createEmptyCanvasDocument())
      } else {
        noteMutator.text = serializeCanvasDocument(parseCanvasDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement])

  const selectBase = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-base content: only overwrite note.text with an empty base
    // when the existing text isn't already a recoverable base definition.
    const { recovered } = parseBaseDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(BaseEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = BaseEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeBaseDocument(createEmptyBaseDocument())
      } else {
        noteMutator.text = serializeBaseDocument(parseBaseDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement])

  const selectSandbox = useCallback(
    async (identifier: typeof JsSandboxEditorIdentifier | typeof WebSandboxEditorIdentifier) => {
      if (!note) {
        return
      }
      if (note.locked) {
        application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
        return
      }

      // Preserve any non-sandbox content: only overwrite note.text with a fresh
      // sandbox when the existing text isn't already a recoverable sandbox doc.
      const { recovered } = parseSandboxDocument(note.text)
      if (!recovered && note.text.length > 0) {
        const proceed = await confirmReplacement(identifier)
        if (!proceed) {
          return
        }
      }

      await application.itemListController.insertCurrentIfTemplate()

      await application.changeAndSaveItem.execute(note, (mutator) => {
        const noteMutator = mutator as NoteMutator
        noteMutator.noteType = NoteType.Unknown
        noteMutator.editorIdentifier = identifier
        if (!recovered || note.text.length === 0) {
          const starter =
            identifier === JsSandboxEditorIdentifier ? createJsSandboxStarter() : createWebSandboxStarter()
          noteMutator.text = serializeSandboxDocument(starter)
        } else {
          noteMutator.text = serializeSandboxDocument(parseSandboxDocument(note.text).document)
        }
      })

      setCurrentFeature(undefined)
      closeMenu()
    },
    [application, note, closeMenu, copy, confirmReplacement],
  )

  const selectCalendar = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-calendar content: only overwrite note.text with an empty
    // calendar when the existing text isn't already a recoverable calendar doc.
    const { recovered } = parseCalendarDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(CalendarEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = CalendarEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeCalendarDocument(createEmptyCalendarDocument())
      } else {
        noteMutator.text = serializeCalendarDocument(parseCalendarDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement])

  const selectKanban = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-kanban content: only overwrite note.text with a starter
    // board when the existing text isn't already a recoverable kanban doc.
    const { recovered } = parseKanbanDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(KanbanEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = KanbanEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeKanbanDocument(
          createKanbanStarter([
            t('editor:kanbanStarterTodo'),
            t('editor:kanbanStarterInProgress'),
            t('editor:kanbanStarterDone'),
          ]),
        )
      } else {
        noteMutator.text = serializeKanbanDocument(parseKanbanDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement, t])

  const selectTimeline = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-timeline content: only overwrite note.text with an empty
    // timeline when the existing text isn't already a recoverable timeline doc.
    const { recovered } = parseTimelineDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(TimelineEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = TimelineEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeTimelineDocument(createEmptyTimelineDocument())
      } else {
        noteMutator.text = serializeTimelineDocument(parseTimelineDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement])

  const selectFlashcards = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-flashcards content: only overwrite note.text with a
    // starter deck when the existing text isn't already a recoverable deck.
    const { recovered } = parseFlashcardsDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(FlashcardsEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = FlashcardsEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeFlashcardsDocument(
          createFlashcardsStarter({ front: t('flashcardsStarterFront'), back: t('flashcardsStarterBack') }),
        )
      } else {
        noteMutator.text = serializeFlashcardsDocument(parseFlashcardsDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement, t])

  const selectMap = useCallback(async () => {
    if (!note) {
      return
    }
    if (note.locked) {
      application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
      return
    }

    // Preserve any non-map content: only overwrite note.text with a starter map
    // when the existing text isn't already a recoverable map doc.
    const { recovered } = parseMapDocument(note.text)
    if (!recovered && note.text.length > 0) {
      const proceed = await confirmReplacement(MapEditorIdentifier)
      if (!proceed) {
        return
      }
    }

    await application.itemListController.insertCurrentIfTemplate()

    await application.changeAndSaveItem.execute(note, (mutator) => {
      const noteMutator = mutator as NoteMutator
      noteMutator.noteType = NoteType.Unknown
      noteMutator.editorIdentifier = MapEditorIdentifier
      if (!recovered || note.text.length === 0) {
        noteMutator.text = serializeMapDocument(createLocalizedMindMapStarter())
      } else {
        noteMutator.text = serializeMapDocument(parseMapDocument(note.text).document)
      }
    })

    setCurrentFeature(undefined)
    closeMenu()
  }, [application, note, closeMenu, copy, confirmReplacement])

  const handleConversionCompletion = useCallback(
    (item?: EditorMenuItem) => {
      const conversionItem = item || pendingConversionItem

      if (!conversionItem || !note) {
        return
      }

      selectComponent(conversionItem.uiFeature, note).catch(console.error)
      closeMenu()
    },
    [pendingConversionItem, note, closeMenu, selectComponent],
  )

  const handleMenuSelection = useCallback(
    async (menuItem: EditorMenuItem) => {
      if (!menuItem.isEntitled) {
        if (menuItem.uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.SuperEditor) {
          premiumModal.showSuperDemo()
          return
        }

        premiumModal.activate(
          getNoteTypePickerMetadata(
            menuItem.uiFeature.featureIdentifier,
            { label: menuItem.uiFeature.displayName },
            copy,
          ).label,
        )
        return
      }

      if (!note) {
        return
      }

      if (note.locked) {
        application.alerts.alert(copy('noteTypePickerLocked')).catch(console.error)
        return
      }

      if (menuItem.uiFeature.noteType === NoteType.Super) {
        if (note.text.length === 0) {
          handleConversionCompletion(menuItem)
          return
        }

        if (note.noteType === NoteType.Super) {
          return
        }

        setPendingConversionItem(menuItem)
        setDisableClickOutside?.(true)
        return
      }

      if (note.noteType === NoteType.Super && note.text.length > 0) {
        setPendingConversionItem(menuItem)
        setDisableClickOutside?.(true)
        return
      }

      let shouldMakeSelection = true

      if (menuItem.uiFeature) {
        const changeRequiresAlert = application.componentManager.doesEditorChangeRequireAlert(
          currentFeature,
          menuItem.uiFeature,
        )

        if (changeRequiresAlert) {
          shouldMakeSelection = await application.alerts.confirm(
            copy('noteTypePickerFormatWarning'),
            copy('noteTypePickerConfirmTitle'),
            copy('noteTypePickerConfirmAction'),
          )
        }
      }

      if (shouldMakeSelection) {
        selectComponent(menuItem.uiFeature, note).catch(console.error)
      }

      closeMenu()

      if (onSelect) {
        onSelect(menuItem.uiFeature)
      }
    },
    [
      note,
      closeMenu,
      onSelect,
      premiumModal,
      application.alerts,
      application.componentManager,
      setDisableClickOutside,
      handleConversionCompletion,
      currentFeature,
      selectComponent,
      copy,
    ],
  )

  const recommendSuper =
    !note ||
    (note.noteType &&
      [NoteType.Plain, NoteType.Markdown, NoteType.RichText, NoteType.Task, NoteType.Code, NoteType.Unknown].includes(
        note.noteType,
      ))

  const closeSuperNoteImporter = () => {
    setPendingConversionItem(null)
    setDisableClickOutside?.(false)
  }
  const closeSuperNoteConverter = () => {
    setPendingConversionItem(null)
    setDisableClickOutside?.(false)
  }

  const structuredActions: Record<StructuredNoteEditorIdentifier, () => Promise<void>> = {
    [CanvasEditorIdentifier]: selectCanvas,
    [BaseEditorIdentifier]: selectBase,
    [JsSandboxEditorIdentifier]: () => selectSandbox(JsSandboxEditorIdentifier),
    [WebSandboxEditorIdentifier]: () => selectSandbox(WebSandboxEditorIdentifier),
    [CalendarEditorIdentifier]: selectCalendar,
    [KanbanEditorIdentifier]: selectKanban,
    [TimelineEditorIdentifier]: selectTimeline,
    [FlashcardsEditorIdentifier]: selectFlashcards,
    [MapEditorIdentifier]: selectMap,
  }
  const choices = [
    ...editorItems.map((item) => {
      const { uiFeature } = item
      const [icon, tint] = getIconAndTintForNoteType(uiFeature.noteType)
      const identifier = uiFeature.featureIdentifier
      const featured = identifier === NativeFeatureIdentifier.TYPES.SuperEditor
      const checked = isSelected(item)
      return {
        identifier,
        ...getNoteTypePickerMetadata(
          identifier,
          { label: uiFeature.displayName, description: uiFeature.description },
          copy,
        ),
        groupId: getEditorMenuItemGroup(item),
        icon,
        iconClassName: `text-accessory-tint-${tint}`,
        checked,
        featured,
        legacy: isLegacyNoteEditor(identifier),
        recommended: featured && !checked && recommendSuper,
        select: () => handleMenuSelection(item),
      }
    }),
    ...structuredNoteEditors.map(({ identifier, label, icon, description }) => ({
      identifier,
      ...getNoteTypePickerMetadata(identifier, { label, description }, copy),
      groupId: getEditorPickerGroupId(identifier),
      icon,
      iconClassName: 'text-neutral',
      checked: note?.editorIdentifier === identifier,
      featured: false,
      legacy: false,
      recommended: false,
      select: structuredActions[identifier],
    })),
  ]
  const groups = groupEditorChoices(choices, (choice) => choice.groupId)

  return (
    <>
      <Menu className="pt-0.5 pb-1" a11yLabel={t('changeNoteType')}>
        <MenuSection>
          <div className="py-3 pe-4 md:pt-0 md:pb-1">
            <div className="px-3">
              <h2 className="text-base font-bold">{t('chooseNoteType')}</h2>
              {unableToFindEditor && <p className="text-warning me-2 pt-1 text-xs">{copy('noteTypePickerMissing')}</p>}
            </div>
          </div>
        </MenuSection>

        {groups.map((group) => (
          <MenuSection key={group.id} title={t(group.labelKey)}>
            {group.items.map((choice) => (
              <MenuRadioButtonItem
                key={choice.identifier}
                onClick={() => void choice.select().catch(console.error)}
                className="flex-row-reversed py-2"
                checked={choice.checked}
                info={choice.description}
              >
                <div className={`flex min-w-0 flex-grow items-center gap-2 ${choice.featured ? 'font-bold' : ''}`}>
                  <Icon type={choice.icon} className={`shrink-0 ${choice.iconClassName}`} />
                  <span>{choice.label}</span>
                  {choice.legacy && (
                    <Pill className="px-1.5 py-0.5" style="info">
                      {t('legacyEditorBadge')}
                    </Pill>
                  )}
                  {choice.recommended && (
                    <Pill className="px-1.5 py-0.5 text-[0.5625rem]" style="info">
                      {t('recommendedNoteType')}
                    </Pill>
                  )}
                </div>
              </MenuRadioButtonItem>
            ))}
          </MenuSection>
        ))}
      </Menu>
      <ModalOverlay isOpen={showSuperNoteImporter} close={closeSuperNoteImporter}>
        {note && (
          <SuperNoteImporter
            note={note}
            application={application}
            onComplete={handleConversionCompletion}
            closeDialog={closeSuperNoteImporter}
          />
        )}
      </ModalOverlay>
      <ModalOverlay
        isOpen={showSuperNoteConverter}
        close={closeSuperNoteConverter}
        className="md:h-full md:max-h-[90%]"
      >
        {note && pendingConversionItem && (
          <SuperNoteConverter
            note={note}
            convertTo={pendingConversionItem}
            closeDialog={closeSuperNoteConverter}
            onComplete={handleConversionCompletion}
          />
        )}
      </ModalOverlay>
    </>
  )
}

export default ChangeEditorMenu
