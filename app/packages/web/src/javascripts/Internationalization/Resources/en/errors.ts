/**
 * English strings for error and status messages (toasts, inline validation,
 * failure notices, retry prompts). Source of truth: other locales fall back to
 * these until translated.
 */
import { componentRecovery } from './componentRecovery'

const errors = { ...componentRecovery }

export default errors
