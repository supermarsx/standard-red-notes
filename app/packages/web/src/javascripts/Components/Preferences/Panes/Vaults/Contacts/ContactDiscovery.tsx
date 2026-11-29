import { useEffect, useState } from 'react'
import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { parseCollaborationIDSafely } from '@/Utils/CollaborationIDQR'
import type { ContactDiscoveryMode } from '@/View/editorBehavior'
import { Subtitle, Text } from '../../../PreferencesComponents/Content'

type DiscoveryStatus = {
  policy: ContactDiscoveryMode
  mode: ContactDiscoveryMode
  incoming: { senderUuid: string; email: string }[]
  matches: { uuid: string; email: string; collaborationId: string }[]
}

const PATH = '/v1/users/me/contact-discovery'

export default function ContactDiscovery() {
  const application = useApplication()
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
      .httpOnlyJsonRequest<DiscoveryStatus>('POST', PATH, { action: 'status' }, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted && response.ok) {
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
      const response = await application.httpOnlyJsonRequest<DiscoveryStatus>('POST', PATH, body)
      if (!response.ok) {
        setError(
          response.status === 429
            ? 'Daily contact request limit reached.'
            : 'Could not update contact discovery. Try again.',
        )
        return
      }
      if (body.action === 'request') {
        setNotice('Request saved. Refresh to see any matches or approvals.')
        setEmail('')
      } else {
        setStatus(response.data)
      }
    } catch {
      setError('Could not reach contact discovery. Try again.')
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
      setError('Enable collaboration in Vaults first to make your CollaborationID available.')
      return
    }
    await run({ action: 'configure', mode, collaborationId: application.contacts.getCollaborationID() })
  }

  async function addContact(match: DiscoveryStatus['matches'][number]) {
    if (parseCollaborationIDSafely(match.collaborationId)?.userUuid !== match.uuid) {
      setError('Could not verify the contact’s CollaborationID.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (
        !application.contacts.findContact(match.uuid) &&
        !(await application.contacts.addTrustedContactFromCollaborationID(match.collaborationId, match.email))
      ) {
        setError('Could not add this contact.')
        return
      }
      setAdded((previous) => new Set([...previous, match.uuid]))
    } catch {
      setError('Could not add this contact.')
    } finally {
      setBusy(false)
    }
  }

  if (!status || (status.policy === 'off' && status.mode === 'off')) {
    return null
  }
  return (
    <div className="border-border mt-4 space-y-3 border-t pt-3">
      <Subtitle>Contact discovery</Subtitle>
      {status.policy === 'off' ? (
        <>
          <Text>Your administrator has paused contact discovery.</Text>
          <Button small label="Turn off my discoverability" disabled={busy} onClick={() => void configure('off')} />
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <>
          <Text>Use an exact account email to request a CollaborationID. Choose who can discover yours.</Text>
          <label className="flex items-center gap-2">
            Who can find me
            <select
              value={status.mode}
              disabled={busy}
              onChange={({ currentTarget }) => {
                const mode = currentTarget.value
                if (mode === 'off' || mode === 'mutual' || mode === 'approval') {
                  void configure(mode)
                }
              }}
            >
              <option value="off">Nobody</option>
              <option value="mutual">Only people I also add</option>
              {status.policy === 'approval' && <option value="approval">People I approve</option>}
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
                  Account email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="border-border bg-default rounded border p-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  Workspace (optional)
                  <input
                    value={workspace}
                    onChange={(event) => setWorkspace(event.target.value)}
                    className="border-border bg-default rounded border p-1"
                  />
                </label>
                <button type="submit" disabled={busy} className="bg-info text-info-contrast rounded px-3 py-1">
                  Request contact
                </button>
              </form>
              <Button small label="Refresh requests" disabled={busy} onClick={() => void run({ action: 'status' })} />
              {status.incoming.map((request) => (
                <div key={request.senderUuid} className="flex flex-wrap items-center gap-2">
                  <span>{request.email}</span>
                  <Button
                    small
                    label="Approve"
                    disabled={busy}
                    onClick={() => void run({ action: 'approve', senderUuid: request.senderUuid })}
                  />
                  <Button
                    small
                    label="Decline"
                    disabled={busy}
                    onClick={() => void run({ action: 'decline', senderUuid: request.senderUuid })}
                  />
                </div>
              ))}
              {status.matches.map((match) => (
                <div key={match.uuid} className="flex items-center gap-2">
                  <span>{match.email}</span>
                  <Button
                    small
                    label={
                      added.has(match.uuid) || application.contacts.findContact(match.uuid)
                        ? 'Added'
                        : 'Add to contacts'
                    }
                    disabled={busy || added.has(match.uuid) || Boolean(application.contacts.findContact(match.uuid))}
                    onClick={() => void addContact(match)}
                  />
                </div>
              ))}
            </>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}
