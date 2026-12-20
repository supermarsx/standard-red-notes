import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { SmartView, SNTag, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { naturalSort } from '@standardrednotes/utils'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createHomeCardId,
  HomeCard,
  HomeCardKind,
  HomeConfig,
  HomeMode,
  HOME_CARD_KINDS,
  HOME_MODES,
  reorderCards,
} from './homeConfigStorage'
import { defaultIconForCard, resolveHomeCardTarget } from './runHomeCard'

type Props = {
  application: WebApplication
  config: HomeConfig
  onChange: (config: HomeConfig) => void
  onDone: () => void
}

const MODE_KEYS = {
  default: 'homeModeDefault',
  note: 'homeModeNote',
  cards: 'homeModeCards',
} as const satisfies Record<HomeMode, string>

const KIND_KEYS = {
  note: 'homeCardOpensNote',
  tag: 'homeCardOpensTopic',
} as const satisfies Record<HomeCardKind, string>

const ICON_CHOICES = [
  ['notes', 'homeIconNotes'],
  ['hashtag', 'homeIconHashtag'],
  ['star', 'homeIconStar'],
  ['pencil', 'homeIconPencil'],
  ['archive', 'homeIconArchive'],
  ['link', 'homeIconLink'],
  ['pin', 'homeIconPin'],
  ['info', 'homeIconInfo'],
] as const

const selectClassName =
  'rounded border border-border bg-default px-2 py-1.5 text-sm text-text focus:border-info focus:outline-none'

/**
 * In-pane editor for the Home configuration. This deliberately lives INSIDE the
 * Home pane (not the Preferences pane registry) so the customization UI ships with
 * the feature. Every change is pushed up via `onChange` and persisted live.
 */
const HomeCustomizeEditor = ({ application, config, onChange, onDone }: Props) => {
  const { t } = useTranslation(['settings', 'common', 'notes'])
  const [draftKind, setDraftKind] = useState<HomeCardKind>('note')
  const [draftTarget, setDraftTarget] = useState('')
  const [draftLabel, setDraftLabel] = useState('')
  const [draftIcon, setDraftIcon] = useState<VectorIconNameOrEmoji>('notes')

  const tags = useMemo<(SNTag | SmartView)[]>(() => {
    const regularTags = naturalSort(application.items.getDisplayableTags(), 'title')
    const smartViews = application.navigationController.smartViews
    return [...smartViews, ...regularTags]
  }, [application])

  const notes = useMemo(() => naturalSort(application.items.getDisplayableNotes(), 'title'), [application])

  const cardTargetOptions = draftKind === 'note' ? notes : tags
  const untitled = (kind: HomeCardKind) => t(kind === 'note' ? 'recentNotesUntitled' : 'commandPaletteUntitled')

  const setMode = (mode: HomeMode) => {
    onChange({ ...config, mode })
  }

  const setHomeNote = (noteUuid: string) => {
    onChange({ ...config, noteUuid: noteUuid || undefined })
  }

  const addCard = () => {
    if (!draftTarget) {
      return
    }
    const newCard: HomeCard = {
      id: createHomeCardId(),
      kind: draftKind,
      targetUuid: draftTarget,
      label: draftLabel.trim() || undefined,
      icon: draftIcon,
    }
    onChange({ ...config, cards: [...config.cards, newCard] })
    setDraftTarget('')
    setDraftLabel('')
  }

  const removeCard = (id: string) => {
    onChange({ ...config, cards: config.cards.filter((card) => card.id !== id) })
  }

  const moveCard = (index: number, direction: -1 | 1) => {
    onChange({ ...config, cards: reorderCards(config.cards, index, direction) })
  }

  const labelForCard = (card: HomeCard): string => {
    const item = resolveHomeCardTarget(application, card)
    return card.label || (item ? item.title || untitled(card.kind) : t('homeMissingItem'))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-text text-sm font-bold">{t('homeCustomize')}</h2>
        <button
          className="bg-info text-info-contrast rounded px-3 py-1.5 text-sm font-semibold hover:brightness-125"
          onClick={onDone}
        >
          {t('common:done')}
        </button>
      </div>

      <label className="text-passive-0 flex flex-col gap-1 text-xs">
        {t('homeModePrompt')}
        <select
          className={selectClassName}
          value={config.mode}
          onChange={(event) => setMode(event.target.value as HomeMode)}
        >
          {HOME_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(MODE_KEYS[mode])}
            </option>
          ))}
        </select>
      </label>

      {config.mode === 'note' && (
        <label className="text-passive-0 flex flex-col gap-1 text-xs">
          {t('homeNoteLabel')}
          <select
            className={selectClassName}
            value={config.noteUuid ?? ''}
            onChange={(event) => setHomeNote(event.target.value)}
          >
            <option value="">{t('homePickNote')}</option>
            {notes.map((note) => (
              <option key={note.uuid} value={note.uuid}>
                {note.title || untitled('note')}
              </option>
            ))}
          </select>
        </label>
      )}

      {config.mode === 'cards' && (
        <div className="flex flex-col gap-3">
          <div>
            <div className="text-text mb-2 text-sm font-semibold">{t('homeCardList')}</div>
            {config.cards.length === 0 ? (
              <div className="text-passive-0 text-xs">{t('homeCardListEmpty')}</div>
            ) : (
              <ul className="flex flex-col gap-1">
                {config.cards.map((card, index) => (
                  <li key={card.id} className="border-border flex items-center gap-2 rounded border px-2 py-1.5">
                    <Icon type={card.icon || defaultIconForCard(card)} size="small" className="flex-shrink-0" />
                    <div className="min-w-0 flex-grow">
                      <div className="text-text truncate text-sm" dir="auto">
                        {labelForCard(card)}
                      </div>
                      <div className="text-passive-0 truncate text-xs">{t(KIND_KEYS[card.kind])}</div>
                    </div>
                    <button
                      className="hover:bg-contrast rounded p-1 disabled:opacity-40"
                      onClick={() => moveCard(index, -1)}
                      disabled={index === 0}
                      aria-label={t('homeCardMoveUp')}
                    >
                      <Icon type="chevron-up" size="small" />
                    </button>
                    <button
                      className="hover:bg-contrast rounded p-1 disabled:opacity-40"
                      onClick={() => moveCard(index, 1)}
                      disabled={index === config.cards.length - 1}
                      aria-label={t('homeCardMoveDown')}
                    >
                      <Icon type="chevron-down" size="small" />
                    </button>
                    <button
                      className="hover:bg-contrast rounded p-1"
                      onClick={() => removeCard(card.id)}
                      aria-label={t('homeCardRemove')}
                    >
                      <Icon type="trash" size="small" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-border flex flex-col gap-2 border-t pt-3">
            <div className="text-text text-sm font-semibold">{t('homeCardAdd')}</div>

            <label className="text-passive-0 flex flex-col gap-1 text-xs">
              {t('homeCardType')}
              <select
                className={selectClassName}
                value={draftKind}
                onChange={(event) => {
                  setDraftKind(event.target.value as HomeCardKind)
                  setDraftTarget('')
                  setDraftIcon(event.target.value === 'note' ? 'notes' : 'hashtag')
                }}
              >
                {HOME_CARD_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(KIND_KEYS[kind])}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-passive-0 flex flex-col gap-1 text-xs">
              {t(draftKind === 'note' ? 'homeKindNote' : 'homeKindTopic')}
              <select
                className={selectClassName}
                value={draftTarget}
                onChange={(event) => setDraftTarget(event.target.value)}
              >
                <option value="">{t('homeSelect')}</option>
                {cardTargetOptions.map((option) => (
                  <option key={option.uuid} value={option.uuid}>
                    {option.title || untitled(draftKind)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-passive-0 flex flex-col gap-1 text-xs">
              {t('homeCardLabel')}
              <input
                className={selectClassName}
                type="text"
                dir="auto"
                value={draftLabel}
                placeholder={t('homeCardLabelPlaceholder')}
                onChange={(event) => setDraftLabel(event.target.value)}
              />
            </label>

            <div className="text-passive-0 flex flex-col gap-1 text-xs">
              {t('notes:iconLabel')}
              <div className="flex flex-wrap gap-1">
                {ICON_CHOICES.map(([icon, labelKey]) => (
                  <button
                    key={icon}
                    className={
                      'hover:bg-contrast rounded border p-1.5 ' +
                      (draftIcon === icon ? 'border-info bg-info-backdrop' : 'border-border')
                    }
                    onClick={() => setDraftIcon(icon)}
                    aria-label={t(labelKey)}
                    aria-pressed={draftIcon === icon}
                  >
                    <Icon type={icon} size="small" />
                  </button>
                ))}
              </div>
            </div>

            <button
              className="bg-info text-info-contrast mt-1 rounded px-3 py-1.5 text-sm font-semibold hover:brightness-125 disabled:opacity-40"
              onClick={addCard}
              disabled={!draftTarget}
            >
              {t('homeCardAdd')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default HomeCustomizeEditor
