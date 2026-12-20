import { WebApplication } from '@/Application/WebApplication'
import { isPayloadSourceRetrieved } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import Icon from '@/Components/Icon/Icon'
import {
  Flashcard,
  FlashcardsDocument,
  countKnownCards,
  encodeFlashcardsPreview,
  createEmptyFlashcardsDocument,
  createFlashcardsId,
  createFlashcardsStarter,
  orderCardsForStudy,
  parseFlashcardsDocument,
  serializeFlashcardsDocument,
} from './FlashcardsDocument'

/** Identifier stored in `note.editorIdentifier` to mark a note as Flashcards. */
export { FlashcardsEditorIdentifier } from '@/Constants/StructuredNoteEditors'

type Props = {
  application: WebApplication
  controller: NoteViewController
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

type Mode = 'edit' | 'study'

export const FlashcardsEditor: FunctionComponent<Props> = ({
  controller,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t } = useTranslation('notes')
  const note = useRef(controller.item)
  const initialParse = useMemo(() => parseFlashcardsDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<FlashcardsDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)
  const [mode, setMode] = useState<Mode>('edit')

  const ignoreNextChange = useRef(false)

  const isReadonly = note.current.locked || Boolean(readonly)

  const persistDocument = useCallback(
    (doc: FlashcardsDocument) => {
      ignoreNextChange.current = true
      void controller.saveAndAwaitLocalPropagation({
        text: serializeFlashcardsDocument(doc),
        isUserModified: true,
        previews: {
          previewPlain: encodeFlashcardsPreview(doc),
          previewHtml: undefined,
        },
      })
    },
    [controller],
  )
  const persist = useEditorPersistenceDebounce({
    controller,
    noteUuid: controller.item.uuid,
    persist: persistDocument,
    disabled: isReadonly,
  })

  const updateDocument = useCallback(
    (updater: (doc: FlashcardsDocument) => FlashcardsDocument) => {
      setDocument((prev) => {
        const next = updater(prev)
        persist(next)
        return next
      })
    },
    [persist],
  )

  // Sync external (remote/retrieved) changes into the local deck.
  useEffect(() => {
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote, source) => {
      if (updatedNote.uuid !== note.current.uuid) {
        return
      }
      note.current = updatedNote
      if (ignoreNextChange.current) {
        ignoreNextChange.current = false
        return
      }
      if (isPayloadSourceRetrieved(source)) {
        const { document: parsed } = parseFlashcardsDocument(updatedNote.text)
        setDocument(parsed)
      }
    })
    return disposer
  }, [controller])

  // --- card mutators -------------------------------------------------------

  const addCard = useCallback(() => {
    if (isReadonly) {
      return
    }
    updateDocument((doc) => ({
      ...doc,
      cards: [...doc.cards, { id: createFlashcardsId('card'), front: '', back: '' }],
    }))
  }, [isReadonly, updateDocument])

  const setCardField = useCallback(
    (cardId: string, field: 'front' | 'back', value: string) => {
      updateDocument((doc) => ({
        ...doc,
        cards: doc.cards.map((c) => (c.id === cardId ? { ...c, [field]: value } : c)),
      }))
    },
    [updateDocument],
  )

  const deleteCard = useCallback(
    (cardId: string) => {
      updateDocument((doc) => ({ ...doc, cards: doc.cards.filter((c) => c.id !== cardId) }))
    },
    [updateDocument],
  )

  const moveCard = useCallback(
    (cardId: string, direction: -1 | 1) => {
      updateDocument((doc) => {
        const index = doc.cards.findIndex((c) => c.id === cardId)
        const target = index + direction
        if (index < 0 || target < 0 || target >= doc.cards.length) {
          return doc
        }
        const cards = [...doc.cards]
        const [moved] = cards.splice(index, 1)
        cards.splice(target, 0, moved)
        return { ...doc, cards }
      })
    },
    [updateDocument],
  )

  /** Record a study review outcome (spaced-repetition-lite bookkeeping). */
  const reviewCard = useCallback(
    (cardId: string, gotIt: boolean) => {
      updateDocument((doc) => ({
        ...doc,
        cards: doc.cards.map((c) => {
          return c.id === cardId
            ? {
                ...c,
                knownCount: gotIt ? (c.knownCount ?? 0) + 1 : 0,
                lastReviewed: Date.now(),
              }
            : c
        }),
      }))
    },
    [updateDocument],
  )

  const knownCount = countKnownCards(document)

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="copy" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">{t('noteTypePickerFlashcards')}</span>
          <span className="text-neutral truncate text-xs">
            {t('flashcardsSummary', { total: document.cards.length, known: knownCount })}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-1">
          <div className="border-border me-1 flex items-center overflow-hidden rounded border">
            <button
              className={classNames(
                'px-2 py-1 text-sm',
                mode === 'edit' ? 'bg-info text-info-contrast' : 'hover:bg-default',
              )}
              onClick={() => setMode('edit')}
            >
              {t('flashcardsEdit')}
            </button>
            <button
              className={classNames(
                'px-2 py-1 text-sm',
                mode === 'study' ? 'bg-info text-info-contrast' : 'hover:bg-default',
              )}
              onClick={() => setMode('study')}
            >
              {t('flashcardsStudy')}
            </button>
          </div>
          {mode === 'edit' && (
            <button
              className="hover:bg-default flex items-center gap-1 rounded px-2 py-1 text-sm disabled:opacity-50"
              onClick={addCard}
              disabled={isReadonly}
              title={t('flashcardsAdd')}
              aria-label={t('flashcardsAdd')}
            >
              <Icon type="add" size="small" />
              <span className="hidden sm:inline">{t('flashcardsCard')}</span>
            </button>
          )}
        </div>
      </div>

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span>{t('flashcardsRecovery')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('flashcardsDismiss')}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-grow overflow-auto p-3">
        {mode === 'edit' ? (
          <EditMode
            document={document}
            isReadonly={isReadonly}
            onAddCard={addCard}
            onSetField={setCardField}
            onDeleteCard={deleteCard}
            onMoveCard={moveCard}
          />
        ) : (
          <StudyMode document={document} onReview={reviewCard} onGoToEdit={() => setMode('edit')} />
        )}
      </div>
    </div>
  )
}

// --- Edit mode -------------------------------------------------------------

type EditModeProps = {
  document: FlashcardsDocument
  isReadonly: boolean
  onAddCard: () => void
  onSetField: (cardId: string, field: 'front' | 'back', value: string) => void
  onDeleteCard: (cardId: string) => void
  onMoveCard: (cardId: string, direction: -1 | 1) => void
}

const EditMode: FunctionComponent<EditModeProps> = ({
  document,
  isReadonly,
  onAddCard,
  onSetField,
  onDeleteCard,
  onMoveCard,
}) => {
  const { t } = useTranslation('notes')
  if (document.cards.length === 0) {
    return (
      <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
        <p className="font-semibold">{t('flashcardsEmpty')}</p>
        <p>{t('flashcardsEmptyHelp')}</p>
        {!isReadonly && (
          <button
            className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
            onClick={onAddCard}
          >
            {t('flashcardsAdd')}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3">
      {document.cards.map((card, index) => (
        <div key={card.id} className="border-border bg-default rounded-md border p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-passive-1 text-xs font-bold">{t('flashcardsPosition', { position: index + 1 })}</span>
            {(card.knownCount ?? 0) > 0 && (
              <span className="bg-success-faded text-success rounded px-1.5 py-0.5 text-xs">
                {t('flashcardsKnownTimes', { times: card.knownCount })}
              </span>
            )}
            <div className="ms-auto flex items-center gap-1">
              <button
                className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly || index === 0}
                onClick={() => onMoveCard(card.id, -1)}
                title={t('flashcardsUp')}
                aria-label={t('flashcardsUp')}
              >
                <Icon type="arrow-up" size="small" />
              </button>
              <button
                className="hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly || index === document.cards.length - 1}
                onClick={() => onMoveCard(card.id, 1)}
                title={t('flashcardsDown')}
                aria-label={t('flashcardsDown')}
              >
                <Icon type="arrow-down" size="small" />
              </button>
              <button
                className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                disabled={isReadonly}
                onClick={() => onDeleteCard(card.id)}
                title={t('flashcardsDelete')}
                aria-label={t('flashcardsDelete')}
              >
                <Icon type="trash" size="small" />
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-passive-1 text-xs">{t('flashcardsFront')}</span>
              <textarea
                className="border-border bg-contrast text-text focus:border-info w-full resize-none rounded border p-2 text-sm outline-none disabled:opacity-50"
                rows={3}
                value={card.front}
                placeholder={t('flashcardsQuestion')}
                dir="auto"
                disabled={isReadonly}
                onChange={(e) => onSetField(card.id, 'front', e.target.value)}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-passive-1 text-xs">{t('flashcardsBack')}</span>
              <textarea
                className="border-border bg-contrast text-text focus:border-info w-full resize-none rounded border p-2 text-sm outline-none disabled:opacity-50"
                rows={3}
                value={card.back}
                placeholder={t('flashcardsAnswer')}
                dir="auto"
                disabled={isReadonly}
                onChange={(e) => onSetField(card.id, 'back', e.target.value)}
              />
            </label>
          </div>
        </div>
      ))}
      {!isReadonly && (
        <button
          className="border-border text-passive-1 hover:border-info hover:text-info flex items-center justify-center gap-1 rounded border border-dashed px-2 py-2 text-sm"
          onClick={onAddCard}
        >
          <Icon type="add" size="small" />
          {t('flashcardsAdd')}
        </button>
      )}
    </div>
  )
}

// --- Study mode ------------------------------------------------------------

type StudyModeProps = {
  document: FlashcardsDocument
  onReview: (cardId: string, gotIt: boolean) => void
  onGoToEdit: () => void
}

const StudyMode: FunctionComponent<StudyModeProps> = ({ document, onReview, onGoToEdit }) => {
  const { t } = useTranslation('notes')
  // Build the study queue once per study session entry. We snapshot ordering so
  // marking a card mid-session doesn't reshuffle the position out from under the
  // user; the spaced-repetition-lite ordering is recomputed on each new session
  // (and reflected next time Study is opened) via orderCardsForStudy.
  const [queue] = useState(() => orderCardsForStudy(document.cards).map((c) => c.id))
  const [position, setPosition] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)

  const currentId = queue[position]
  // Re-resolve the card from the (possibly mutated) document so we always show
  // fresh front/back text even after edits in another session.
  const current: Flashcard | undefined = useMemo(
    () => document.cards.find((c) => c.id === currentId),
    [document.cards, currentId],
  )

  const advance = useCallback(() => {
    setFlipped(false)
    setPosition((prev) => prev + 1)
  }, [])

  const handleMark = useCallback(
    (gotIt: boolean) => {
      if (current) {
        onReview(current.id, gotIt)
      }
      setReviewedCount((prev) => prev + 1)
      advance()
    },
    [advance, current, onReview],
  )

  const restart = useCallback(() => {
    setPosition(0)
    setFlipped(false)
    setReviewedCount(0)
  }, [])

  if (document.cards.length === 0) {
    return (
      <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
        <p className="font-semibold">{t('flashcardsNoStudy')}</p>
        <p>{t('flashcardsNoStudyHelp')}</p>
        <button
          className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
          onClick={onGoToEdit}
        >
          {t('flashcardsAddMany')}
        </button>
      </div>
    )
  }

  // Finished the queue (or current id vanished due to deletion).
  if (position >= queue.length || !current) {
    const known = countKnownCards(document)
    return (
      <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
        <Icon type="check-circle" className="text-success mb-2" size="large" />
        <p className="font-semibold">{t('flashcardsComplete')}</p>
        <p>{t('flashcardsReviewed', { reviewed: reviewedCount, total: queue.length, known })}</p>
        <button
          className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
          onClick={restart}
        >
          {t('flashcardsRetry')}
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      {/* Progress */}
      <div className="text-passive-1 mb-3 flex items-center justify-between text-xs">
        <span>{t('flashcardsProgress', { position: position + 1, total: queue.length })}</span>
        <span>{t('flashcardsKnown', { known: countKnownCards(document) })}</span>
      </div>
      <div className="bg-contrast h-1 w-full overflow-hidden rounded">
        <div className="bg-info h-full transition-all" style={{ width: `${(position / queue.length) * 100}%` }} />
      </div>

      {/* Card */}
      <button
        className="border-border bg-default hover:border-info my-4 flex min-h-[12rem] flex-grow flex-col items-center justify-center rounded-lg border p-6 text-center"
        onClick={() => setFlipped((prev) => !prev)}
        aria-label={t(flipped ? 'flashcardsShowFront' : 'flashcardsReveal')}
      >
        <span className="text-passive-1 mb-2 text-xs tracking-wide uppercase">
          {t(flipped ? 'flashcardsBack' : 'flashcardsFront')}
        </span>
        <span className="text-text text-lg break-words whitespace-pre-wrap" dir="auto">
          {(flipped ? current.back : current.front) || (
            <span className="text-passive-2 italic">{t(flipped ? 'flashcardsNoAnswer' : 'flashcardsNoQuestion')}</span>
          )}
        </span>
        {!flipped && <span className="text-passive-1 mt-3 text-xs">{t('flashcardsRevealHint')}</span>}
      </button>

      {/* Controls */}
      {flipped ? (
        <div className="flex items-center gap-2">
          <button
            className="bg-danger text-danger-contrast flex flex-1 items-center justify-center gap-1 rounded px-3 py-2 text-sm font-semibold hover:opacity-90"
            onClick={() => handleMark(false)}
          >
            <Icon type="close" size="small" />
            {t('flashcardsAgain')}
          </button>
          <button
            className="bg-success text-success-contrast flex flex-1 items-center justify-center gap-1 rounded px-3 py-2 text-sm font-semibold hover:opacity-90"
            onClick={() => handleMark(true)}
          >
            <Icon type="check" size="small" />
            {t('flashcardsGotIt')}
          </button>
        </div>
      ) : (
        <button
          className="border-border bg-contrast hover:border-info rounded border px-3 py-2 text-sm font-semibold"
          onClick={() => setFlipped(true)}
        >
          {t('flashcardsReveal')}
        </button>
      )}
    </div>
  )
}

export const initializeFlashcardsNoteText = (): string =>
  serializeFlashcardsDocument(
    createFlashcardsStarter({
      front: i18n.t('notes:flashcardsStarterFront'),
      back: i18n.t('notes:flashcardsStarterBack'),
    }),
  )
export const initializeEmptyFlashcardsNoteText = (): string =>
  serializeFlashcardsDocument(createEmptyFlashcardsDocument())
