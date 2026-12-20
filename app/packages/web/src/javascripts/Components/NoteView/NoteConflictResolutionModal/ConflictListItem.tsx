import { SNNote, classNames } from '@standardrednotes/snjs'
import { MouseEventHandler } from 'react'
import { useTranslation } from 'react-i18next'
import { FOCUSABLE_BUT_NOT_TABBABLE } from '@/Constants/Constants'
import { useApplication } from '../../ApplicationProvider'
import { useNoteAttributes } from '../../NotesOptions/NoteAttributes'
import CheckIndicator from '../../Checkbox/CheckIndicator'
import { VisuallyHidden } from '@ariakit/react'
import Icon from '../../Icon/Icon'
import StyledTooltip from '../../StyledTooltip/StyledTooltip'
import { ConflictOriginBadge } from './ConflictVersionLabels'
import type { ConflictVersionLabel } from './conflictVersionOrigin'

export const ConflictListItem = ({
  isSelected,
  onClick,
  title,
  note,
  disabled,
  originLabel,
}: {
  isSelected: boolean
  disabled: boolean
  onClick: MouseEventHandler<HTMLButtonElement>
  title: string
  note: SNNote
  originLabel?: ConflictVersionLabel
}) => {
  const application = useApplication()
  const { t, i18n } = useTranslation(['notes', 'settings'])
  const number = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language)
  const { words, characters, paragraphs, userModifiedDate, dateCreated, format } = useNoteAttributes(application, note)
  const canShowStats =
    words !== undefined && characters !== undefined && paragraphs !== undefined && (format === 'txt' || format === 'md')

  return (
    <button
      tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
      className={classNames(
        'text-text flex w-full flex-col overflow-hidden border-l-2 bg-transparent px-3 py-2.5 pl-4 text-left text-sm select-none',
        isSelected ? 'border-info bg-info-backdrop' : 'border-transparent',
        disabled
          ? 'cursor-not-allowed opacity-75'
          : 'hover:bg-contrast hover:text-foreground focus:bg-info-backdrop cursor-pointer focus:shadow-none',
      )}
      onClick={onClick}
      data-selected={isSelected}
      disabled={disabled}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <CheckIndicator checked={isSelected} />
        <div className="font-semibold">{title}</div>
        <ConflictOriginBadge label={originLabel} />
      </div>
      <div className="text-neutral w-full text-sm lg:text-xs">
        <div className="mb-1.5 flex items-center gap-2">
          <StyledTooltip gutter={8} label={t('settings:conflictLastModified')} className="!z-modal">
            <div className="flex-shrink-0">
              <Icon type="restore" size="medium" />
            </div>
          </StyledTooltip>
          <VisuallyHidden>{t('settings:conflictLastModified')}</VisuallyHidden> {userModifiedDate}
        </div>
        <div className="mb-1.5 flex items-center gap-2">
          <StyledTooltip gutter={8} label={t('settings:conflictCreated')} className="!z-modal">
            <div className="flex-shrink-0">
              <Icon type="pencil-filled" size="medium" />
            </div>
          </StyledTooltip>
          <VisuallyHidden>{t('settings:conflictCreated')}</VisuallyHidden> {dateCreated}
        </div>
        <div className="mb-1.5 flex items-center gap-2 overflow-hidden">
          <StyledTooltip gutter={8} label={t('settings:conflictNoteId')} className="!z-modal">
            <div className="flex-shrink-0">
              <Icon type="info" size="medium" />
            </div>
          </StyledTooltip>
          <VisuallyHidden>{t('settings:conflictNoteId')}</VisuallyHidden>
          <div className="overflow-hidden text-ellipsis whitespace-nowrap">{note.uuid}</div>
        </div>
        {canShowStats ? (
          <div className="flex items-center gap-2">
            <StyledTooltip gutter={8} label={t('wordCount', { count: words })} className="!z-modal">
              <div className="flex items-center gap-1">
                <Icon type="line-width" size="medium" />
                {number.format(words)}
              </div>
            </StyledTooltip>
            <StyledTooltip gutter={8} label={t('characterCount', { count: characters })} className="!z-modal">
              <div className="flex items-center gap-1">
                <Icon type="bold" size="small" />
                <span>{number.format(characters)}</span>
              </div>
            </StyledTooltip>
            <StyledTooltip gutter={8} label={t('paragraphCount', { count: paragraphs })} className="!z-modal">
              <div className="flex items-center gap-1">
                <Icon type="paragraph" size="medium" />
                <span>{number.format(paragraphs)}</span>
              </div>
            </StyledTooltip>
          </div>
        ) : null}
      </div>
    </button>
  )
}
