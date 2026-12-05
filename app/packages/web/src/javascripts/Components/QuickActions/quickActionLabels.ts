import type { TFunction } from 'i18next'
import { getSystemViewLabelKey } from '../Tags/systemViewLabelKey'
import type { QuickActionType } from './quickActionsStorage'

type TranslateQuickAction = TFunction<['notes', 'navigation', 'settings']>
type QuickActionTarget = { uuid: string; title: string }

/** Localize app-supplied names and leave custom note, topic and view titles alone. */
export function quickActionTargetTitle(
  t: TranslateQuickAction,
  target: QuickActionTarget | undefined,
  type: QuickActionType,
): string {
  if (!target) {
    return t('settings:homeMissingItem')
  }
  const viewKey = getSystemViewLabelKey(target.uuid)
  if (viewKey) {
    return t(`navigation:${viewKey}`)
  }
  return target.title || t(type === 'open-note' ? 'settings:recentNotesUntitled' : 'settings:homeMissingItem')
}

export function defaultQuickActionLabel(
  t: TranslateQuickAction,
  target: QuickActionTarget | undefined,
  type: QuickActionType,
): string {
  const title = quickActionTargetTitle(t, target, type)
  const isolatedTitle = `\u2068${title}\u2069`
  switch (type) {
    case 'recent-in':
      return t('quickActionsRecentIn', { title: isolatedTitle })
    case 'new-note-in':
      return t('quickActionsNewIn', { title: isolatedTitle })
    default:
      return title
  }
}
