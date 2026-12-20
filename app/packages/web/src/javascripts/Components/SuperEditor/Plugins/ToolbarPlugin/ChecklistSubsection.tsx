import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CHECKLIST_GENERATE_CAP_MAX,
  CHECKLIST_GENERATE_CAP_MIN,
  normalizeChecklistGenerateCap,
} from '../../Checklist/checklistBackfill'
import type { ChecklistGenerationResult } from '../../Checklist/checklistGeneration'

export type ChecklistSubsectionProps = {
  /** "Completed tasks move out of the way" (device-local, not synced). */
  autoMoveCompleted: boolean
  onToggleAutoMoveCompleted: () => void
  /** Un-tick every row of the checklist the caret is in. */
  onRestoreCompleted: () => void
  /** False when the selection touches no checklist row; the bulk actions need one. */
  hasChecklistSelection: boolean
  onCompleteAll: () => void
  onCompleteSelected: () => void
  onUncompleteSelected: () => void
  /** Synced: write down missed occurrences of an overdue recurring task. */
  autoGenerate: boolean
  onAutoGenerateChange: (next: boolean) => void
  /** Synced: most occurrences one pass may materialize. Already clamped by the caller. */
  generateCap: number
  onGenerateCapChange: (next: number) => void
  onGenerateNow: () => void
  /**
   * What the last explicit "Generate now" did, or null before one has run in this
   * note. Null renders NO result line at all — "not run yet" must never be drawn
   * as a measured zero.
   */
  lastGeneration: ChecklistGenerationResult | null
}

/**
 * The "Checklists" bordered subsection card: every checklist-wide control in one
 * place instead of three bare toolbar buttons whose scope you had to guess.
 *
 * Kept as its own small, pure, jest-mountable component on the
 * `NavigationLayoutSubsection` model (and for the same reason): the full
 * ToolbarPlugin closes over deep editor state, so a card rendered as inline JSX
 * inside it is far harder to exercise directly. State arrives as props and every
 * action leaves as a callback — nothing here reads the editor, the application or
 * a preference store.
 *
 * It hosts the device-local "move completed out of the way" toggle, restore, the
 * three bulk-completion actions, and the two synced recurrence-generation
 * settings plus an explicit "Generate now".
 */
export const ChecklistSubsection: FunctionComponent<ChecklistSubsectionProps> = ({
  autoMoveCompleted,
  onToggleAutoMoveCompleted,
  onRestoreCompleted,
  hasChecklistSelection,
  onCompleteAll,
  onCompleteSelected,
  onUncompleteSelected,
  autoGenerate,
  onAutoGenerateChange,
  generateCap,
  onGenerateCapChange,
  onGenerateNow,
  lastGeneration,
}) => {
  const { t, i18n } = useTranslation(['editor', 'settings'])
  const number = new Intl.NumberFormat(i18n.language)
  const actionClassName =
    'border-border bg-default hover:bg-contrast focus:border-info rounded-md border px-2 py-1 text-xs disabled:cursor-default disabled:opacity-50 disabled:hover:bg-default'

  return (
    <div className="border-border rounded-md border p-3" data-super-toolbar-checklist-subsection="">
      <div className="text-sm font-medium">{t('ribbonGroup_checklist')}</div>

      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={autoMoveCompleted} onChange={onToggleAutoMoveCompleted} />
        {t('checklistMoveCompleted')}
      </label>
      <p className="text-passive-1 mt-1 text-xs">{t('checklistMoveCompletedHelp')}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={actionClassName}
          onClick={onRestoreCompleted}
          disabled={!hasChecklistSelection}
        >
          {t('restoreCompletedTasks')}
        </button>
        <button type="button" className={actionClassName} onClick={onCompleteAll} disabled={!hasChecklistSelection}>
          {t('completeAllChecklistItems')}
        </button>
        <button
          type="button"
          className={actionClassName}
          onClick={onCompleteSelected}
          disabled={!hasChecklistSelection}
        >
          {t('completeSelectedChecklistItems')}
        </button>
        <button
          type="button"
          className={actionClassName}
          onClick={onUncompleteSelected}
          disabled={!hasChecklistSelection}
        >
          {t('uncompleteSelectedChecklistItems')}
        </button>
      </div>
      <p className="text-passive-1 mt-1 text-xs">
        {hasChecklistSelection ? t('checklistSelectionScope') : t('noChecklistItemsSelected')}
      </p>

      <div className="border-border mt-3 rounded-md border p-3">
        <div className="text-sm font-medium">{t('prefsRecurrenceTitle', { ns: 'settings' })}</div>

        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={autoGenerate}
            onChange={(event) => onAutoGenerateChange(event.target.checked)}
          />
          {t('prefsRecurrenceCatchUp', { ns: 'settings' })}
        </label>
        <p className="text-passive-1 mt-1 text-xs">{t('prefsRecurrenceCatchUpHelp', { ns: 'settings' })}</p>

        <div className="mt-2 flex items-center justify-between gap-2">
          <label className="text-passive-1 text-xs" htmlFor="checklist-generate-cap">
            {t('prefsRecurrenceCap', { ns: 'settings' })}
          </label>
          <input
            id="checklist-generate-cap"
            type="number"
            min={CHECKLIST_GENERATE_CAP_MIN}
            max={CHECKLIST_GENERATE_CAP_MAX}
            value={generateCap}
            onChange={(event) => {
              const parsed = parseInt(event.target.value, 10)
              if (!Number.isNaN(parsed)) {
                onGenerateCapChange(normalizeChecklistGenerateCap(parsed))
              }
            }}
            className="border-border bg-default focus:border-info h-8 w-20 rounded-md border px-2 text-sm focus:outline-none"
          />
        </div>
        <p className="text-passive-1 mt-1 text-xs">
          {t('prefsRecurrenceCapHelp', {
            ns: 'settings',
            min: number.format(CHECKLIST_GENERATE_CAP_MIN),
            max: number.format(CHECKLIST_GENERATE_CAP_MAX),
          })}
        </p>

        <div className="mt-2 flex items-center gap-2">
          <button type="button" className={actionClassName} onClick={onGenerateNow}>
            {t('checklistGenerateNow')}
          </button>
          <span className="text-passive-1 text-xs">{t('checklistGenerateNowHelp')}</span>
        </div>
        {lastGeneration !== null && (
          <p role="status" className="mt-1 text-xs" data-super-toolbar-checklist-generation-result="">
            {lastGeneration.generated === 0 && lastGeneration.summaries === 0 && lastGeneration.advanced === 0
              ? t('checklistGenerationNone', { examined: number.format(lastGeneration.examined) })
              : t('checklistGenerationResult', {
                  generated: number.format(lastGeneration.generated),
                  tasks: number.format(lastGeneration.tasks),
                })}
            {lastGeneration.summaries > 0 && (
              <> {t('checklistGenerationSummaries', { summaries: number.format(lastGeneration.summaries) })}</>
            )}
          </p>
        )}

        <p className="text-passive-1 mt-2 text-xs">{t('checklistGenerationSubtasks')}</p>
        <p className="text-passive-1 mt-1 text-xs">{t('checklistMonthEndHelp')}</p>
      </div>
    </div>
  )
}
