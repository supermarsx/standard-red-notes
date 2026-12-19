import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import type { WebApplication } from '@/Application/WebApplication'
import AppPasswords from './AppPasswords/AppPasswords'
import TrustedDevices from './TrustedDevices/TrustedDevices'
import McpTokens from './McpTokens/McpTokens'
import CalDavTokens from './CalDav/CalDavTokens'
import Webhooks from './Webhooks/Webhooks'

const categories = [
  ['mcpTokenTitle', McpTokens],
  ['appPasswordTitle', AppPasswords],
  ['webhookTitle', Webhooks],
  ['trustedDevicesTitle', TrustedDevices],
  ['caldavTokensTitle', CalDavTokens],
] as const

// Keep only the selected directory mounted. Avoid fetching five private lists
// on entry and discard one-time credentials when leaving their section.
export function CredentialDirectories({ application }: { application: WebApplication }) {
  const { t } = useTranslation('settings')
  const [selected, setSelected] = useState(0)
  const Directory = categories[selected][1]
  return (
    <>
      <nav aria-label={t('tokensDevices')} className="mb-4 flex flex-wrap gap-1">
        {categories.map(([label], index) => (
          <button
            type="button"
            key={label}
            aria-pressed={selected === index}
            className="hover:bg-contrast aria-pressed:bg-info-backdrop aria-pressed:text-info rounded-md px-3 py-2 text-sm font-medium"
            onClick={() => setSelected(index)}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <Directory application={application} />
    </>
  )
}
