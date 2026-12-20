import SidebarButton from './SidebarButton'
import { trashActions } from './trashActions'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { FeaturesController } from '@/Controllers/FeaturesController'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { ContentType, SmartView, SystemViewId, isSystemView } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import {
  FormEventHandler,
  FunctionComponent,
  KeyboardEventHandler,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { classNames } from '@standardrednotes/utils'
import { FOCUSABLE_BUT_NOT_TABBABLE } from '@/Constants/Constants'
import { useApplication } from '../ApplicationProvider'
import { navigationTagRowProjection, useNavigationMini } from './navigationMini'
import { getSystemViewLabelKey } from './systemViewLabelKey'

type Props = {
  view: SmartView
  tagsState: NavigationController
  features: FeaturesController
  setEditingSmartView: (smartView: SmartView) => void
}

const PADDING_BASE_PX = 14
const PADDING_PER_LEVEL_PX = 21

const getIconClass = (view: SmartView, isSelected: boolean): string => {
  const mapping: Partial<Record<SystemViewId, string>> = {
    [SystemViewId.StarredNotes]: 'text-warning',
  }

  return mapping[view.uuid as SystemViewId] || (isSelected ? 'text-info' : 'text-neutral')
}

const SmartViewsListItem: FunctionComponent<Props> = ({ view, tagsState, setEditingSmartView }) => {
  const application = useApplication()
  const { t } = useTranslation(['navigation', 'notes', 'common'])

  const [title, setTitle] = useState(view.title || '')
  const inputRef = useRef<HTMLInputElement>(null)

  const level = 0
  const isSelected = tagsState.selected?.uuid === view.uuid
  const isEditing = tagsState.editingTag === view

  useEffect(() => {
    setTitle(view.title || '')
  }, [setTitle, view])

  const selectCurrentTag = useCallback(async () => {
    await tagsState.setSelectedTag(view, 'views', {
      userTriggered: true,
    })
  }, [tagsState, view])

  const onBlur = useCallback(() => {
    tagsState.save(view, title).catch(console.error)
    setTitle(view.title)
  }, [tagsState, view, title, setTitle])

  const onInput: FormEventHandler = useCallback(
    (e) => {
      const value = (e.target as HTMLInputElement).value
      setTitle(value)
    },
    [setTitle],
  )

  const onKeyUp: KeyboardEventHandler = useCallback(
    (e) => {
      if (e.code === 'Enter') {
        inputRef.current?.blur()
        e.preventDefault()
      }
    },
    [inputRef],
  )

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus()
    }
  }, [inputRef, isEditing])

  const onClickEdit = useCallback(() => {
    setEditingSmartView(view)
  }, [setEditingSmartView, view])

  const onClickDelete = useCallback(() => {
    tagsState.remove(view, true).catch(console.error)
  }, [tagsState, view])

  const isFaded = false
  const iconClass = getIconClass(view, isSelected)

  const [conflictsCount, setConflictsCount] = useState(0)

  useEffect(() => {
    if (view.uuid !== SystemViewId.Conflicts) {
      return
    }

    return application.items.streamItems(ContentType.TYPES.Note, () => {
      setConflictsCount(application.items.numberOfNotesWithConflicts())
    })
  }, [application, view])

  // Read before the early return below: hooks must run unconditionally.
  const isMini = useNavigationMini()
  const systemViewLabelKey = getSystemViewLabelKey(view.uuid)
  const displayTitle = systemViewLabelKey ? t(systemViewLabelKey) : title
  const row = navigationTagRowProjection({
    mini: isMini,
    level,
    indentPx: level * PADDING_PER_LEVEL_PX + PADDING_BASE_PX,
    label: view.uuid === SystemViewId.AllNotes ? t('allNotes') : displayTitle,
  })

  if (view.uuid === SystemViewId.Conflicts && !conflictsCount) {
    return null
  }

  return (
    <SidebarButton
      menuTitle={displayTitle}
      actions={() => {
        if (view.uuid === SystemViewId.TrashedNotes) {
          return trashActions(application, {
            restore: t('common:restore') + ' ' + t('allNotes'),
            failed: () => t('notes:trashActionFailed'),
            empty: t('notes:emptyTrash'),
          })
        }
        return isSystemView(view)
          ? []
          : [
              { label: t('common:edit'), run: onClickEdit },
              { label: t('common:delete'), run: onClickDelete, danger: true },
            ]
      }}
      tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
      className={classNames(
        'tag group py-0.5 focus-visible:!shadow-inner md:py-0',
        row.paddingClassName,
        isSelected && 'selected',
        isFaded && 'opacity-50',
      )}
      {...row.labelProps}
      onClick={selectCurrentTag}
      style={row.style}
    >
      <div className="tag-info">
        <div className={classNames('tag-icon', !isMini && 'me-2')}>
          <Icon type={view.iconString} className={classNames(iconClass, 'group-hover:text-text')} />
        </div>
        {row.showTitle &&
          (isEditing ? (
            <input
              dir="auto"
              className={'title editing text-mobile-navigation-list-item lg:text-navigation-list-item'}
              id={`react-tag-${view.uuid}`}
              onBlur={onBlur}
              onInput={onInput}
              value={title}
              onKeyUp={onKeyUp}
              spellCheck={false}
              ref={inputRef}
            />
          ) : (
            <div
              dir="auto"
              className={
                'title text-mobile-navigation-list-item lg:text-navigation-list-item overflow-hidden text-start'
              }
              id={`react-tag-${view.uuid}`}
            >
              {displayTitle}
            </div>
          ))}
        {row.showCount && (
          <div className={'count text-base lg:text-sm'}>
            {view.uuid === SystemViewId.AllNotes && tagsState.allNotesCount}
            {view.uuid === SystemViewId.Conflicts && conflictsCount}
          </div>
        )}
      </div>

      {row.showMenu && !isSystemView(view) && (
        <div className="meta">
          {view.conflictOf && (
            <div className="text-danger -mt-1 text-[0.625rem] font-bold">{t('notes:conflictedCopy')}</div>
          )}

          {isSelected && (
            <div className="menu">
              <a
                className="item"
                onClick={(event) => {
                  event.stopPropagation()
                  onClickEdit()
                }}
              >
                {t('common:edit')}
              </a>
              <a
                className="item"
                onClick={(event) => {
                  event.stopPropagation()
                  onClickDelete()
                }}
              >
                {t('common:delete')}
              </a>
            </div>
          )}
        </div>
      )}
    </SidebarButton>
  )
}

export default observer(SmartViewsListItem)
