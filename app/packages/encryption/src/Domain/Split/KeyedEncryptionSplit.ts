import { DecryptedPayloadInterface } from '@standardrednotes/models'

import { AbstractKeySplit } from './AbstractKeySplit'

export type KeyedEncryptionSplit = AbstractKeySplit<DecryptedPayloadInterface>
