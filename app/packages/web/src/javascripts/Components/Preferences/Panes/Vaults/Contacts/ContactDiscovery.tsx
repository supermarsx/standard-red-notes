import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { AvatarBadge } from '@/Avatar/Avatar'
import { normalizeStoredAvatar } from '@/Avatar/avatarCore'
import { useStoredAvatar } from '@/Avatar/useStoredAvatar'
import { parseCollaborationIDSafely } from '@/Utils/CollaborationIDQR'
import { type ContactDiscoveryMode, useEditorBehavior } from '@/View/editorBehavior'
import { Subtitle, Text } from '../../../PreferencesComponents/Content'

type DiscoveryStatus = {
  policy: ContactDiscoveryMode
  mode: ContactDiscoveryMode
  avatarAllowed?: boolean
  avatarPublished?: boolean
  incoming: { senderUuid: string; email: string }[]
  matches: { uuid: string; email: string; collaborationId: string; avatar?: string | null }[]
}

const PATH = '/v1/users/me/contact-discovery'

function isDiscoveryMode(value: unknown): value is ContactDiscoveryMode {
  return value === 'off' || value === 'mutual' || value === 'approval'
}

function isDiscoveryStatus(value: unknown): value is DiscoveryStatus {
  if (!value || typeof value !== 'object') {
    return false
  }
  const status = value as Partial<DiscoveryStatus>
  return (
    isDiscoveryMode(status.policy) &&
    isDiscoveryMode(status.mode) &&
    Array.isArray(status.incoming) &&
    Array.isArray(status.matches)
  )
}

export default function ContactDiscovery() {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const { policy } = useEditorBehavior(application)
  const avatar = useStoredAvatar(application)
  const [status, setStatus] = useState<DiscoveryStatus>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (typeof application.httpOnlyJsonRequest !== 'function') {
      return
    }
    const controller = new AbortController()
    void application
      .httpOnlyJsonRequest<unknown>('POST', PATH, { action: 'status' }, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted && response.ok && isDiscoveryStatus(response.data)) {
          setStatus(response.data)
        }
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [application])

  async function run(body: Record<string, unknown>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await application.httpOnlyJsonRequest<unknown>('POST', PATH, body)
      if (!response.ok) {
        setError(response.status === 429 ? 'discoveryLimit' : 'discoveryUpdateFailed')
        return
      }
      if (body.action === 'request') {
        setNotice('discoveryRequestSaved')
        setEmail('')
      } else if (isDiscoveryStatus(response.data)) {
        setStatus(response.data)
      } else {
        setError('discoveryUnavailable')
      }
    } catch {
      setError('discoveryUnavailable')
    } finally {
      setBusy(false)
    }
  }

  async function configure(mode: ContactDiscoveryMode) {
    if (mode === 'off') {
      await run({ action: 'configure', mode })
      return
    }
    if (!application.contacts.isCollaborationEnabled()) {
      setError('enableCollaborationFirst')
      return
    }
    await run({ action: 'configure', mode, collaborationId: application.contacts.getCollaborationID() })
  }

  async function addContact(match: DiscoveryStatus['matches'][number]) {
    if (parseCollaborationIDSafely(match.collaborationId)?.userUuid !== match.uuid) {
      setError('contactVerificationFailed')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (
        !application.contacts.findContact(match.uuid) &&
        !(await application.contacts.addTrustedContactFromCollaborationID(match.collaborationId, match.email))
      ) {
        setError('contactAddFailed')
        return
      }
      setAdded((previous) => new Set([...previous, match.uuid]))
    } catch {
      setError('contactAddFailed')
    } finally {
      setBusy(false)
    }
  }

  if (!status || (status.policy === 'off' && status.mode === 'off')) {
    return null
  }
  const avatarsAllowed =
    status.avatarAllowed === true && policy.allowContactDiscoveryAvatars !== false && policy.contactDiscovery !== 'off'
  return (
    <div className="border-border mt-4 space-y-3 border-t pt-3">
      <Subtitle>{t('discoveryTitle')}</Subtitle>
      {status.policy === 'off' ? (
        <>
          <Text>{t('discoveryPaused')}</Text>
          <Button small label={t('disableDiscovery')} disabled={busy} onClick={() => void configure('off')} />
          {error && <p role="alert">{t(error)}</p>}
        </>
      ) : (
        <>
          <Text>{t('discoveryHelp')}</Text>
          <label className="flex items-center gap-2">
            {t('discoveryAudience')}
            <select
              value={status.mode}
              disabled={busy}
              onChange={({ currentTarget }) => {
                const mode = currentTarget.value
                if (isDiscoveryMode(mode)) {
                  void configure(mode)
                }
              }}
            >
              <option value="off">{t('discoveryNobody')}</option>
              <option value="mutual">{t('discoveryMutual')}</option>
              {status.policy === 'approval' && <option value="approval">{t('discoveryApproval')}</option>}
            </select>
          </label>
          {status.mode !== 'off' && (
            <>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void run({ action: 'request', email, ...(workspace.trim() && { workspace: workspace.trim() }) })
                }}
              >
                <label className="flex flex-col gap-1">
                  {t('accountEmail')}
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="border-border bg-default rounded border p-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  {t('optionalWorkspace')}
                  <input
                    value={workspace}
                    onChange={(event) => setWorkspace(event.target.value)}
                    className="border-border bg-default rounded border p-1"
                  />
                </label>
                <button type="submit" disabled={busy} className="bg-info text-info-contrast rounded px-3 py-1">
                  {t('requestContact')}
                </button>
              </form>
              <Button
                small
                label={t('refreshRequests')}
                disabled={busy}
                onClick={() => void run({ action: 'status' })}
              />
              {status.incoming.map((request) => (
                <div key={request.senderUuid} className="flex flex-wrap items-center gap-2">
                  <span>{request.email}</span>
                  <Button
                    small
                    label={t('approve')}
                    disabled={busy}
                    onClick={() => void run({ action: 'approve', senderUuid: request.senderUuid })}
                  />
                  <Button
                    small
                    label={t('decline')}
                    disabled={busy}
                    onClick={() => void run({ action: 'decline', senderUuid: request.senderUuid })}
                  />
                </div>
              ))}
              {status.matches.map((match) => (
                <div key={match.uuid} className="flex items-center gap-2">
                  <AvatarBadge
                    email={match.email}
                    image={avatarsAllowed ? normalizeStoredAvatar(match.avatar) : null}
                  />
                  <span>{match.email}</span>
                  <Button
                    small
                    label={
                      added.has(match.uuid) || application.contacts.findContact(match.uuid)
                        ? t('added')
                        : t('addToContacts')
                    }
                    disabled={busy || added.has(match.uuid) || Boolean(application.contacts.findContact(match.uuid))}
                    onClick={() => void addContact(match)}
                  />
                </div>
              ))}
            </>
          )}
          {notice && <p role="status">{t(notice)}</p>}
          {error && <p role="alert">{t(error)}</p>}
        </>
      )}
      {status.mode !== 'off' && (avatarsAllowed || status.avatarPublished) && (
        <div className="border-border space-y-2 border-t pt-3">
          <Subtitle>{t('discoveryProfilePicture')}</Subtitle>
          <Text>{t('discoveryProfilePictureHelp')}</Text>
          <div className="flex flex-wrap gap-2">
            {avatarsAllowed && (
              <Button
                small
                disabled={busy || !avatar}
                label={status.avatarPublished ? t('updateDiscoveryPhoto') : t('shareDiscoveryPhoto')}
                onClick={() => {
                  if (avatar) {
                    void run({ action: 'avatar', avatar })
                  }
                }}
              />
            )}
            {status.avatarPublished && (
              <Button
                small
                disabled={busy}
                label={t('removeDiscoveryPhoto')}
                onClick={() => void run({ action: 'avatar', avatar: null })}
              />
            )}
          </div>
          {avatarsAllowed && !avatar && <Text>{t('discoveryPhotoMissing')}</Text>}
        </div>
      )}
    </div>
  )
}
