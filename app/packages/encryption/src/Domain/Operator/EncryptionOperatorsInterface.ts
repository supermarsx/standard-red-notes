import { ProtocolVersion } from '@standardrednotes/models'
import { AnyOperatorInterface } from './OperatorInterface/TypeCheck'

export interface EncryptionOperatorsInterface {
  operatorForVersion(version: ProtocolVersion): AnyOperatorInterface
  defaultOperator(): AnyOperatorInterface
  deinit(): void
}
