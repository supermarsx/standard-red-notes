import { useCallback, useId, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { NoteType, SNNote } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { SplitMode } from '@/Utils/NoteSplitting/splitNoteContent'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'

type Props = {
  application: WebApplication
  note: SNNote
  isOpen: boolean
  close: () => void
}

const MODE_OPTIONS = [
  {
    id: 'headings',
    label: 'splitNoteHeadings',
    description: 'splitNoteHeadingsHelp',
  },
  {
    id: 'hr',
    label: 'splitNoteRule',
    description: 'splitNoteRuleHelp',
  },
  {
    id: 'delimiter',
    label: 'splitNoteDelimiterMode',
    description: 'splitNoteDelimiterHelp',
  },
] as const satisfies readonly { id: SplitMode; label: string; description: string }[]

const SplitNoteModalContent = observer(({ application, note, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation(['notes', 'common'])
  const fieldId = useId()
  const notesController = application.notesController

  const [mode, setMode] = useState<SplitMode>('headings')
  const [delimiter, setDelimiter] = useState<string>('---')
  const [inheritTags, setInheritTags] = useState(true)
  const [keepOriginal, setKeepOriginal] = useState(true)
  const [linkParts, setLinkParts] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [splitFailed, setSplitFailed] = useState(false)

  const isSuper = note.noteType === NoteType.Super

  const { partCount, previewFailed } = useMemo(() => {
    try {
      const parts = notesController.previewSplitNote(note, {
        mode,
        delimiter: mode === 'delimiter' ? delimiter : undefined,
      })
      return { partCount: parts.length, previewFailed: false }
    } catch {
      return { partCount: 0, previewFailed: true }
    }
    // Recompute when inputs that affect the split change.
  }, [notesController, note, mode, delimiter])

  const canSplit = partCount >= 2 && !(mode === 'delimiter' && delimiter.length === 0)

  const onConfirm = useCallback(async () => {
    setSplitFailed(false)
    setSubmitting(true)
    try {
      const created = await notesController.splitNote(note, {
        mode,
        delimiter: mode === 'delimiter' ? delimiter : undefined,
        inheritTags,
        keepOriginal,
        linkParts,
      })
      if (created.length > 0) {
        close()
      }
    } catch {
      setSplitFailed(true)
    } finally {
      setSubmitting(false)
    }
  }, [notesController, note, mode, delimiter, inheritTags, keepOriginal, linkParts, close])

  return (
    <Modal
      title={t('splitNoteTitle')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t('common:cancel'),
          type: 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
        {
          label: submitting ? t('splitNotePending') : t('splitNoteConfirm', { count: partCount }),
          type: 'primary',
          onClick: () => void onConfirm(),
          disabled: !canSplit || submitting,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {isSuper && (
          <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
            <div className="text-warning font-semibold">{t('splitNotePlainParts')}</div>
            <p className="mt-1">{t('splitNotePlainPartsHelp')}</p>
          </div>
        )}

        {/* Mode selection */}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">{t('splitNoteMethod')}</legend>
          {MODE_OPTIONS.map((option) => (
            <label key={option.id} className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name={`${fieldId}-mode`}
                className="mt-1"
                checked={mode === option.id}
                onChange={() => setMode(option.id)}
              />
              <span className="flex flex-col">
                <span className="text-sm">{t(option.label)}</span>
                <span className="text-passive-0 text-xs">{t(option.description)}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {mode === 'delimiter' && (
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId} className="text-sm font-semibold">
              {t('splitNoteDelimiter')}
            </label>
            <input
              id={fieldId}
              dir="auto"
              className="border-border bg-default rounded border px-2 py-1.5 text-sm"
              value={delimiter}
              onChange={(event) => setDelimiter(event.target.value)}
              placeholder={t('splitNoteDelimiterPlaceholder')}
              aria-invalid={delimiter.length === 0 || undefined}
              aria-describedby={delimiter.length === 0 ? `${fieldId}-delimiter-error` : undefined}
            />
            {delimiter.length === 0 && (
              <span id={`${fieldId}-delimiter-error`} className="text-danger text-xs">
                {t('splitNoteDelimiterRequired')}
              </span>
            )}
          </div>
        )}

        {/* Toggles */}
        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={inheritTags} onChange={(event) => setInheritTags(event.target.checked)} />
            {t('splitNoteInheritTags')}
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={linkParts} onChange={(event) => setLinkParts(event.target.checked)} />
            {t('splitNoteLinkParts')}
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={keepOriginal} onChange={(event) => setKeepOriginal(event.target.checked)} />
            {t('splitNoteKeepOriginal')}
          </label>
          {!keepOriginal && <span className="text-warning ms-6 text-xs">{t('splitNoteTrashWarning')}</span>}
        </div>

        {/* Preview */}
        <div className="border-border bg-contrast rounded border p-3 text-sm" role="status">
          {previewFailed ? (
            <span className="text-danger">{t('splitNotePreviewFailed')}</span>
          ) : canSplit ? (
            <span>
              <Trans t={t} i18nKey="splitNotePreview" count={partCount} components={{ strong: <strong /> }} />
            </span>
          ) : (
            <span className="text-passive-0">{t('splitNoteNoMatch')}</span>
          )}
        </div>
        {splitFailed && (
          <p role="alert" className="text-danger text-sm">
            {t('splitNoteFailed')}
          </p>
        )}
      </div>
    </Modal>
  )
})

const SplitNoteModal = ({ application, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[34rem]">
      <SplitNoteModalContent application={application} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(SplitNoteModal)
