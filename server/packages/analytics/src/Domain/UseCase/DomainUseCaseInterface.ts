import { Result } from '@standardrednotes/domain-core'

export interface DomainUseCaseInterface<T> {
  execute(...args: any[]): Promise<Result<T>>
}
