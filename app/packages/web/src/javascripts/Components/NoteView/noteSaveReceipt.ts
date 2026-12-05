export type NoteSaveReceiptInput = {
  localState: 'idle' | 'writing' | 'failed'
  localError: boolean
  syncError: boolean
  syncTakingTooLong: boolean
  pendingRoom: boolean
  draft: boolean
  deviceOnly: boolean
  dirty: boolean
  neverSynced: boolean
}

export function noteSaveReceiptKey({
  localState,
  localError,
  syncError,
  syncTakingTooLong,
  pendingRoom,
  draft,
  deviceOnly,
  dirty,
  neverSynced,
}: NoteSaveReceiptInput) {
  if (localState === 'failed' || localError || (syncError && !dirty)) {
    return 'saveReceiptFailed'
  }
  if (localState === 'writing') {
    return 'saveReceiptWriting'
  }
  if (pendingRoom) {
    return 'saveReceiptRoomPending'
  }
  if (draft) {
    return 'saveReceiptDraft'
  }
  if (deviceOnly) {
    return 'saveReceiptLocal'
  }
  if (dirty || neverSynced) {
    return syncError || syncTakingTooLong ? 'saveReceiptDelayed' : 'saveReceiptQueued'
  }
  return 'saveReceiptSynced'
}
