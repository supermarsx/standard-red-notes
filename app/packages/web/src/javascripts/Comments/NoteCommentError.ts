import type { TFunction } from 'i18next'
import noteComments from '@/Internationalization/Resources/en/noteComments'

type CommentErrorKey = Extract<keyof typeof noteComments, `commentError${string}`>

/** A stable error for assistant and storage callers with a localized presentation in the editor. */
export class NoteCommentError extends Error {
  constructor(
    readonly key: CommentErrorKey,
    readonly limit?: number,
  ) {
    super(noteComments[key].replace('{{limit}}', String(limit)))
  }
}

export function displayCommentError(failure: unknown, t: TFunction, language: string): string {
  if (failure instanceof NoteCommentError) {
    return t(`sharing:${failure.key}`, {
      limit: failure.limit?.toLocaleString(language),
      defaultValue: failure.message,
    })
  }
  if (failure instanceof Error) {
    return failure.message
  }
  return t('sharing:commentErrorSave', { defaultValue: noteComments.commentErrorSave })
}
