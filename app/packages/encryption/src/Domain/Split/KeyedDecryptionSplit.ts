import { EncryptedPayloadInterface } from '@standardrednotes/models'

import { AbstractKeySplit } from './AbstractKeySplit'

export type KeyedDecryptionSplit = AbstractKeySplit<EncryptedPayloadInterface>
