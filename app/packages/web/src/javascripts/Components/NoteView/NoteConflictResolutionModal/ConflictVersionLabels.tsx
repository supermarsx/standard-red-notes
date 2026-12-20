import { SNNote, classNames } from '@standardrednotes/snjs'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  ConflictVersionLabel,
  labelConflictVersions,
  readConflictCopyOrigin,
  ConflictVersionOrigin,
} from './conflictVersionOrigin'

/** Labels for the original and its copies; re-read whenever the set of versions changes. */
export const useConflictVersionLabels = (
  currentNote: SNNote,
  conflictedNotes: SNNote[],
  readOrigin: (copyUuid: string) => ConflictVersionOrigin = readConflictCopyOrigin,
): Map<string, ConflictVersionLabel> =>
  useMemo(
    () =>
      labelConflictVersions(
        currentNote.uuid,
        conflictedNotes.map((note) => note.uuid),
        readOrigin,
      ),
    [conflictedNotes, currentNote.uuid, readOrigin],
  )

/** The origin in words, or the version's role when its origin is not provable. */
export const conflictOriginText = (label: ConflictVersionLabel | undefined, t: TFunction): string => {
  if (label?.origin === 'local') {
    return t('settings:conflictOriginLocal')
  }
  if (label?.origin === 'remote') {
    return t('settings:conflictOriginRemote')
  }
  return t(label?.role === 'copy' ? 'settings:conflictCopyVersion' : 'settings:conflictOriginalVersion')
}

/** "Version 2 (From the server)": a version's name with where it came from. */
export const conflictVersionWithOrigin = (
  name: string,
  label: ConflictVersionLabel | undefined,
  t: TFunction,
): string => t('settings:conflictVersionWithOrigin', { version: name, origin: conflictOriginText(label, t) })

export const ConflictOriginBadge = ({ label }: { label: ConflictVersionLabel | undefined }) => {
  const { t } = useTranslation('settings')
  return (
    <span
      data-conflict-origin={label?.origin ?? 'unknown'}
      title={label?.origin ? undefined : t('conflictOriginUnknownHint')}
      className={classNames(
        'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-xs font-semibold',
        label?.origin === 'local' && 'border-info text-info',
        label?.origin === 'remote' && 'border-warning text-warning',
        !label?.origin && 'border-border text-neutral',
      )}
    >
      {conflictOriginText(label, t)}
    </span>
  )
}

/** The always-visible header above one version in the side-by-side preview. */
export const ConflictVersionHeader = ({
  name,
  label,
  note,
}: {
  name: string
  label: ConflictVersionLabel | undefined
  note: SNNote
}) => {
  const { t, i18n } = useTranslation('settings')
  const modified = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    note.userModifiedDate,
  )
  return (
    <div
      className="border-border bg-contrast flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-1.5 text-sm"
      data-conflict-version-header={note.uuid}
    >
      <span className="font-semibold">{name}</span>
      <ConflictOriginBadge label={label} />
      <span className="text-neutral text-xs">{t('conflictModifiedAt', { date: modified })}</span>
    </div>
  )
}

/** Which side the red and the green of the diff belong to. */
export const ConflictDiffLegend = ({ first, second }: { first: string; second: string }) => {
  const { t } = useTranslation('settings')
  return (
    <div
      className="border-border flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-1.5 text-sm"
      data-conflict-diff-legend
    >
      <span className="flex items-center gap-1.5" data-diff-side="removed">
        <span className="bg-danger inline-block h-3 w-3 shrink-0 rounded-sm" aria-hidden />
        {t('conflictDiffOnlyInFirst', { version: first })}
      </span>
      <span className="flex items-center gap-1.5" data-diff-side="added">
        <span className="bg-success inline-block h-3 w-3 shrink-0 rounded-sm" aria-hidden />
        {t('conflictDiffOnlyInSecond', { version: second })}
      </span>
    </div>
  )
}
