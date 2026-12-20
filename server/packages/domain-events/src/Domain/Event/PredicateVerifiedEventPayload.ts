import { Predicate, PredicateVerificationResult } from '@standardrednotes/predicates'

export interface PredicateVerifiedEventPayload {
  predicate: Predicate
  predicateVerificationResult: PredicateVerificationResult
}
