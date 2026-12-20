import { SystemViewId } from '@standardrednotes/snjs'

const labels = {
  [SystemViewId.AllNotes]: 'notes',
  [SystemViewId.Files]: 'files',
  [SystemViewId.ArchivedNotes]: 'archived',
  [SystemViewId.TrashedNotes]: 'trash',
  [SystemViewId.UntaggedNotes]: 'untagged',
  [SystemViewId.StarredNotes]: 'starred',
  [SystemViewId.Conflicts]: 'conflicts',
} as const satisfies Record<SystemViewId, string>

export function getSystemViewLabelKey(uuid: string) {
  return Object.prototype.hasOwnProperty.call(labels, uuid) ? labels[uuid as SystemViewId] : undefined
}
