import { ConflictType, ConflictParams } from '@standardrednotes/responses'
import { FullyFormedPayloadInterface, TrustedConflictParams } from '@standardrednotes/models'

export type TrustedServerConflictMap = Partial<Record<ConflictType, TrustedConflictParams[]>>
export type DecryptedServerConflictMap = Partial<Record<ConflictType, ConflictParams<FullyFormedPayloadInterface>[]>>
