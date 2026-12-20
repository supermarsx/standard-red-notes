import { Predicate, PredicateVerificationResult } from '@standardrednotes/predicates'

export type UpdatePredicateStatusDTO = {
  predicate: Predicate
  predicateVerificationResult: PredicateVerificationResult
}
