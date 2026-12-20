import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { SmartView, SNTag, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { naturalSort } from '@standardrednotes/utils'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { quickActionTargetTitle } from './quickActionLabels'
import { createQuickActionId, QuickAction, QuickActionType, QUICK_ACTION_TYPES } from './quickActionsStorage'
import { resolveQuickActionTarget } from './runQuickAction'

type Props = {
  application: WebApplication
  actions: QuickAction[]
  onChange: (actions: QuickAction[]) => void
}

const typeLabelKeys = {
  'new-note-in': 'quickActionsNewType',
  'recent-in': 'quickActionsRecentType',
  'open-note': 'quickActionsOpenType',
  'go-to': 'quickActionsGoType',
} as const satisfies Record<QuickActionType, string>

const iconChoices = [
  ['star', 'settings:homeIconStar'],
  ['add', 'quickActionsIconAdd'],
  ['notes', 'settings:homeIconNotes'],
  ['restore', 'quickActionsIconHistory'],
  ['hashtag', 'settings:homeIconHashtag'],
  ['pencil', 'settings:homeIconPencil'],
  ['archive', 'settings:homeIconArchive'],
  ['link', 'settings:homeIconLink'],
] as const satisfies ReadonlyArray<readonly [VectorIconNameOrEmoji, string]>

/** Whether the action type targets a note (vs a tag/folder/smart view). */
function targetsNote(type: QuickActionType): boolean {
  return type === 'open-note'
}

const QuickActionsConfig = ({ application, actions, onChange }: Props) => {
  const { t } = useTranslation(['notes', 'navigation', 'settings'])
  const [draftType, setDraftType] = useState<QuickActionType>('new-note-in')
  const [draftTarget, setDraftTarget] = useState('')
  const [draftLabel, setDraftLabel] = useState('')
  const [draftIcon, setDraftIcon] = useState<VectorIconNameOrEmoji>('star')

  const tags = useMemo<(SNTag | SmartView)[]>(() => {
    const regularTags = naturalSort(application.items.getDisplayableTags(), 'title')
    const smartViews = application.navigationController.smartViews
    return [...smartViews, ...regularTags]
  }, [application])

  const notes = useMemo(() => naturalSort(application.items.getDisplayableNotes(), 'title'), [application])

  const targetOptions = useMemo(() => {
    const targets = targetsNote(draftType) ? notes : tags
    return targets.map((target) => ({ uuid: target.uuid, title: quickActionTargetTitle(t, target, draftType) }))
  }, [draftType, notes, tags, t])

  const addAction = () => {
    if (!draftTarget) {
      return
    }
    const newAction: QuickAction = {
      id: createQuickActionId(),
      type: draftType,
      targetUuid: draftTarget,
      label: draftLabel.trim() || undefined,
      icon: draftIcon,
    }
    onChange([...actions, newAction])
    setDraftTarget('')
    setDraftLabel('')
  }

  const removeAction = (id: string) => {
    onChange(actions.filter((action) => action.id !== id))
  }

  const moveAction = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= actions.length) {
      return
    }
    const next = [...actions]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    onChange(next)
  }

  const selectClassName =
    'rounded border border-border bg-default px-2 py-1.5 text-sm text-text focus:border-info focus:outline-none'

  return (
    <div className="flex max-h-[28rem] w-80 flex-col gap-3 px-3 py-2">
      <div>
        <div className="text-text mb-2 text-sm font-semibold">{t('quickActionsYours')}</div>
        {actions.length === 0 ? (
          <div className="text-passive-0 text-xs">{t('quickActionsEmpty')}</div>
        ) : (
          <ul className="flex flex-col gap-1">
            {actions.map((action, index) => (
              <li key={action.id} className="border-border flex items-center gap-2 rounded border px-2 py-1.5">
                <Icon type={(action.icon as VectorIconNameOrEmoji) || 'star'} size="small" className="flex-shrink-0" />
                <div className="min-w-0 flex-grow">
                  <div className="text-text truncate text-sm" dir="auto">
                    {action.label ||
                      quickActionTargetTitle(t, resolveQuickActionTarget(application, action), action.type)}
                  </div>
                  <div className="text-passive-0 truncate text-xs">{t(typeLabelKeys[action.type])}</div>
                </div>
                <button
                  className="hover:bg-contrast rounded p-1 disabled:opacity-40"
                  onClick={() => moveAction(index, -1)}
                  disabled={index === 0}
                  aria-label={t('quickActionsMoveUp')}
                >
                  <Icon type="chevron-up" size="small" />
                </button>
                <button
                  className="hover:bg-contrast rounded p-1 disabled:opacity-40"
                  onClick={() => moveAction(index, 1)}
                  disabled={index === actions.length - 1}
                  aria-label={t('quickActionsMoveDown')}
                >
                  <Icon type="chevron-down" size="small" />
                </button>
                <button
                  className="hover:bg-contrast rounded p-1"
                  onClick={() => removeAction(action.id)}
                  aria-label={t('quickActionsRemove')}
                >
                  <Icon type="trash" size="small" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-border flex flex-col gap-2 border-t pt-3">
        <div className="text-text text-sm font-semibold">{t('quickActionsAdd')}</div>

        <label className="text-passive-0 flex flex-col gap-1 text-xs">
          {t('quickActionsAction')}
          <select
            className={selectClassName}
            value={draftType}
            onChange={(event) => {
              setDraftType(event.target.value as QuickActionType)
              setDraftTarget('')
            }}
          >
            {QUICK_ACTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(typeLabelKeys[type])}
              </option>
            ))}
          </select>
        </label>

        <label className="text-passive-0 flex flex-col gap-1 text-xs">
          {t(targetsNote(draftType) ? 'settings:homeKindNote' : 'settings:homeKindTopic')}
          <select
            className={selectClassName}
            value={draftTarget}
            onChange={(event) => setDraftTarget(event.target.value)}
          >
            <option value="">{t('settings:homeSelect')}</option>
            {targetOptions.map((option) => (
              <option key={option.uuid} value={option.uuid}>
                {option.title}
              </option>
            ))}
          </select>
        </label>

        <label className="text-passive-0 flex flex-col gap-1 text-xs">
          {t('settings:homeCardLabel')}
          <input
            className={selectClassName}
            type="text"
            value={draftLabel}
            placeholder={t('settings:homeCardLabelPlaceholder')}
            dir="auto"
            onChange={(event) => setDraftLabel(event.target.value)}
          />
        </label>

        <div className="text-passive-0 flex flex-col gap-1 text-xs">
          {t('quickActionsIcon')}
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('quickActionsIcon')}>
            {iconChoices.map(([icon, iconLabel]) => (
              <button
                key={icon}
                className={
                  'hover:bg-contrast rounded border p-1.5 ' +
                  (draftIcon === icon ? 'border-info bg-info-backdrop' : 'border-border')
                }
                onClick={() => setDraftIcon(icon)}
                aria-label={t(iconLabel)}
                aria-pressed={draftIcon === icon}
              >
                <Icon type={icon} size="small" />
              </button>
            ))}
          </div>
        </div>

        <button
          className="bg-info text-info-contrast mt-1 rounded px-3 py-1.5 text-sm font-semibold hover:brightness-125 disabled:opacity-40"
          onClick={addAction}
          disabled={!draftTarget}
        >
          {t('quickActionsAdd')}
        </button>
      </div>
    </div>
  )
}

export default QuickActionsConfig
