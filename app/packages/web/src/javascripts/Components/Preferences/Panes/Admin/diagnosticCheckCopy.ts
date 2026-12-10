import { useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/adminDiagnosticsChecks'
import type { CheckId } from './diagnosticChecks'
import { FILE_TRANSFER_BYTES } from './diagnosticFileTransfer'
import type { RemedyEffort } from './diagnosticRemedies'

const checkKeySuffixes = {
  negotiation: 'Negotiation',
  capabilities: 'Capabilities',
  ticket: 'Ticket',
  'control-plane': 'ControlPlane',
  marker: 'Marker',
  'app-shell': 'AppShell',
  'sync-worker': 'SyncWorker',
  'server-build': 'ServerBuild',
  sync: 'Sync',
  revisions: 'Revisions',
  'file-transfer': 'FileTransfer',
} as const satisfies Record<CheckId, string>

const effortKeys = {
  'account-setting': 'adminDiagEffortAccount',
  restart: 'adminDiagEffortRestart',
  rebuild: 'adminDiagEffortRebuild',
  'peer-service': 'adminDiagEffortPeer',
  device: 'adminDiagEffortDevice',
  'client-update': 'adminDiagEffortClientUpdate',
  'upgrade-server': 'adminDiagEffortServerUpgrade',
  none: 'adminDiagEffortUnavailable',
  wait: 'adminDiagEffortWait',
  'no-action': 'adminDiagEffortNoAction',
} as const satisfies Record<RemedyEffort, keyof typeof english>

export const diagnosticEffortKey = (effort: RemedyEffort) => effortKeys[effort]
export const diagnosticCheckTitleKey = (id: CheckId) => `adminDiagCheckTitle${checkKeySuffixes[id]}` as const

export function useDiagnosticCheckCopy() {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const fileSize = () => new Intl.NumberFormat(locale).format(FILE_TRANSFER_BYTES / 1024)
  const copy = (key: keyof typeof english, values?: Record<string, string>) =>
    t(key, {
      ...values,
      defaultValue: english[key].replace(/\{\{(\w+)\}\}/g, (original, name: string) => values?.[name] ?? original),
    })
  const title = (id: CheckId) => copy(diagnosticCheckTitleKey(id))
  return {
    title,
    description: (id: CheckId) =>
      copy(
        `adminDiagCheckDescription${checkKeySuffixes[id]}`,
        id === 'file-transfer' ? { size: fileSize() } : undefined,
      ),
    completedNote: (detail: string, description: string) =>
      copy('adminDiagCheckCompletedNote', { detail, description }),
    writes: (ids: readonly CheckId[]) => {
      const clauses = ids.map((id) => {
        if (id === 'ticket') {
          return copy('adminDiagCheckWritesTicket')
        }
        if (id === 'file-transfer') {
          return copy('adminDiagCheckWritesFileTransfer', { size: fileSize() })
        }
        return copy('adminDiagCheckWritesOther', { check: title(id) })
      })
      if (locale === undefined || /^en\b/.test(locale)) {
        return clauses.join(', and ')
      }
      return typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(locale).format(clauses) : clauses.join(', ')
    },
    effort: (effort: RemedyEffort) => copy(diagnosticEffortKey(effort)),
    noRemedy: () => copy('adminDiagEffortMissing'),
  }
}
