import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { classNames, EditorLineWidth, SNNote, PrefDefaults, LocalPrefKey } from '@standardrednotes/snjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../Button/Button'
import Modal, { ModalAction } from '../Modal/Modal'
import ModalDialogButtons from '../Modal/ModalDialogButtons'
import RadioButtonGroup from '../RadioButtonGroup/RadioButtonGroup'
import { EditorMargins, EditorMaxWidths } from './EditorWidths'
import { useApplication } from '../ApplicationProvider'
import ModalOverlay from '../Modal/ModalOverlay'
import { CHANGE_EDITOR_WIDTH_COMMAND } from '@standardrednotes/ui-services'
import { observer } from 'mobx-react-lite'
import Switch from '../Switch/Switch'

const DoubleSidedArrow = ({ className }: { className?: string }) => {
  return (
    <div
      className={classNames(
        'relative h-[2px] w-full bg-current',
        'before:absolute before:top-1/2 before:-left-px before:h-0 before:w-0 before:-translate-y-1/2 before:border-t-[6px] before:border-r-[6px] before:border-b-[6px] before:border-current before:border-t-transparent before:border-b-transparent',
        'after:absolute after:top-1/2 after:-right-px after:h-0 after:w-0 after:-translate-y-1/2 after:border-t-[6px] after:border-b-[6px] after:border-l-[6px] after:border-current after:border-t-transparent after:border-b-transparent',
        className,
      )}
    />
  )
}

const EditorWidthSelectionModal = ({
  initialValue,
  handleChange,
  close,
  note,
}: {
  initialValue: EditorLineWidth
  handleChange: (value: EditorLineWidth, setGlobally: boolean) => void
  close: () => void
  note: SNNote | undefined
}) => {
  const { t } = useTranslation(['settings', 'common', 'editor'])
  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const [value, setValue] = useState<EditorLineWidth>(() => initialValue)
  const [setGlobally, setSetGlobally] = useState(false)

  const options = useMemo(
    () => Object.values(EditorLineWidth).map((value) => ({ label: t(`editorAppearanceWidth_${value}`), value })),
    [t],
  )

  const accept = useCallback(() => {
    handleChange(value, setGlobally)
    close()
  }, [close, handleChange, setGlobally, value])

  const actions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:cancel'),
        type: 'cancel',
        onClick: close,
        mobileSlot: 'left',
      },
      {
        label: t('common:done'),
        type: 'primary',
        onClick: accept,
        mobileSlot: 'right',
      },
    ],
    [accept, close, t],
  )

  const DynamicMargin = (
    <div className="text-passive-2 text-center text-sm">
      <div className={value !== EditorLineWidth.Dynamic ? 'hidden' : ''}>
        <div className="mb-2">{EditorMargins[value]}</div>
        <DoubleSidedArrow />
      </div>
    </div>
  )

  return (
    <Modal
      title={t('editorAppearanceWidthChange')}
      close={close}
      customHeader={<></>}
      customFooter={<></>}
      disableCustomHeader={isMobileScreen}
      actions={actions}
      className="flex min-h-[50vh] flex-col"
    >
      <div className="bg-passive-5 flex min-h-0 flex-grow flex-col overflow-hidden rounded p-4 pb-0">
        <div
          className={classNames(
            'bg-default grid flex-grow grid-cols-[0fr_1fr_0fr] gap-3 rounded rounded-b-none px-2 pt-4 shadow-[0_1px_4px_rgba(0,0,0,0.12),0_2px_8px_rgba(0,0,0,0.04)] transition-all duration-200 md:px-4',
            value === EditorLineWidth.Narrow && 'md:grid-cols-[1fr_60%_1fr]',
            value === EditorLineWidth.Wide && 'md:grid-cols-[1fr_70%_1fr]',
            value === EditorLineWidth.Dynamic && 'md:grid-cols-[1fr_80%_1fr]',
            value === EditorLineWidth.FullWidth && 'md:grid-cols-[1fr_95%_1fr]',
          )}
        >
          {DynamicMargin}
          <div className="text-info flex flex-col">
            <div className="mb-2 text-center text-sm">
              {value === EditorLineWidth.Narrow || value === EditorLineWidth.Wide
                ? t('editorAppearanceWidthMax', { width: EditorMaxWidths[value] })
                : EditorMaxWidths[value]}
            </div>
            <DoubleSidedArrow />
            <div className="w-full flex-grow bg-[linear-gradient(transparent_50%,var(--sn-stylekit-info-color)_50%)] bg-[length:100%_2.5rem] bg-repeat-y opacity-10" />
          </div>
          {DynamicMargin}
        </div>
      </div>
      {!!note && (
        <div className="border-border bg-default border-t px-4 py-2">
          <label className="flex items-center gap-2">
            <Switch checked={setGlobally} onChange={setSetGlobally} />
            <span>
              {t('editorAppearanceWidthGlobal')}
              {note.editorWidth != undefined && (
                <span className="text-passive-0 block text-sm">{t('editorAppearanceWidthGlobalHint')}</span>
              )}
            </span>
          </label>
        </div>
      )}
      <ModalDialogButtons className="justify-center md:justify-between">
        <RadioButtonGroup items={options} value={value} onChange={(value) => setValue(value as EditorLineWidth)} />
        <div className="hidden items-center gap-2 md:flex">
          <Button onClick={close}>{t('common:cancel')}</Button>
          <Button onClick={accept} primary>
            {t('editor:apply')}
          </Button>
        </div>
      </ModalDialogButtons>
    </Modal>
  )
}

const EditorWidthSelectionModalWrapper = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()
  const { notesController } = application

  const [isOpen, setIsOpen] = useState(false)
  const [isGlobal, setIsGlobal] = useState(false)

  const note = notesController.selectedNotesCount === 1 && !isGlobal ? notesController.selectedNotes[0] : undefined

  const lineWidth = note
    ? notesController.getEditorWidthForNote(note)
    : application.preferences.getLocalValue(LocalPrefKey.EditorLineWidth, PrefDefaults[LocalPrefKey.EditorLineWidth])

  const setLineWidth = useCallback(
    (lineWidth: EditorLineWidth, setGlobally: boolean) => {
      if (note && !setGlobally) {
        notesController.setNoteEditorWidth(note, lineWidth).catch(console.error)
      } else {
        application.preferences.setLocalValue(LocalPrefKey.EditorLineWidth, lineWidth)
      }
    },
    [application, note, notesController],
  )

  const toggle = useCallback(() => {
    setIsOpen((open) => !open)
  }, [])

  useEffect(() => {
    return application.commands.addWithShortcut(
      CHANGE_EDITOR_WIDTH_COMMAND,
      'Current note',
      t('editorAppearanceWidthChange'),
      (_, data) => {
        if (typeof data === 'boolean' && data) {
          setIsGlobal(data)
        } else {
          setIsGlobal(false)
        }
        toggle()
      },
      'line-width',
    )
  }, [application, t, toggle])

  return (
    <ModalOverlay
      isOpen={isOpen}
      close={toggle}
      className="select-none md:min-w-[40vw]"
      aria-label={t('editorAppearanceWidthChange')}
    >
      <EditorWidthSelectionModal initialValue={lineWidth} handleChange={setLineWidth} close={toggle} note={note} />
    </ModalOverlay>
  )
}

export default observer(EditorWidthSelectionModalWrapper)
