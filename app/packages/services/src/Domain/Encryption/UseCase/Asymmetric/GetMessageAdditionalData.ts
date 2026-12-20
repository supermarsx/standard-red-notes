import { SyncUseCaseInterface, Result } from '@standardnotes/domain-core'
import { AsymmetricallyEncryptedString, EncryptionOperatorsInterface } from '@standardrednotes/encryption'
import { AsymmetricItemAdditionalData } from '@standardrednotes/encryption/src/Domain/Types/EncryptionAdditionalData'

export class GetMessageAdditionalData implements SyncUseCaseInterface<AsymmetricItemAdditionalData> {
  constructor(private operators: EncryptionOperatorsInterface) {}

  execute(dto: { message: AsymmetricallyEncryptedString }): Result<AsymmetricItemAdditionalData> {
    const operator = this.operators.defaultOperator()

    return operator.asymmetricStringGetAdditionalData({ encryptedString: dto.message })
  }
}
