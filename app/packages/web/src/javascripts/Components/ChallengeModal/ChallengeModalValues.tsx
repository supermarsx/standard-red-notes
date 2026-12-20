import { ChallengePrompt } from '@standardrednotes/snjs'
import { InputValue } from './InputValue'

export type ChallengeModalValues = Record<ChallengePrompt['id'], InputValue>
