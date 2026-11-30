import { noteSaveReceiptKey } from './noteSaveReceipt'

const clean = {
  localState: 'idle',
  localError: false,
  syncError: false,
  syncTakingTooLong: false,
  pendingRoom: false,
  draft: false,
  deviceOnly: false,
  dirty: false,
  neverSynced: false,
} as const

test('separates device writes and server confirmation', () => {
  expect(noteSaveReceiptKey({ ...clean, localState: 'writing' })).toBe('saveReceiptWriting')
  expect(noteSaveReceiptKey({ ...clean, dirty: true })).toBe('saveReceiptQueued')
  expect(noteSaveReceiptKey({ ...clean, dirty: true, syncError: true })).toBe('saveReceiptDelayed')
  expect(noteSaveReceiptKey(clean)).toBe('saveReceiptSynced')
})

test('device-only, failed and undurable edits never report server confirmation', () => {
  expect(noteSaveReceiptKey({ ...clean, deviceOnly: true })).toBe('saveReceiptLocal')
  expect(noteSaveReceiptKey({ ...clean, localError: true, dirty: true })).toBe('saveReceiptFailed')
  expect(noteSaveReceiptKey({ ...clean, pendingRoom: true })).toBe('saveReceiptRoomPending')
  expect(noteSaveReceiptKey({ ...clean, neverSynced: true })).toBe('saveReceiptQueued')
})
