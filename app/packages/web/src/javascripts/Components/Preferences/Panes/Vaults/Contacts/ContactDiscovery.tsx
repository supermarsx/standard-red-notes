import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import type { TrustedContactInterface } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { AvatarBadge } from '@/Avatar/Avatar'
import { normalizeStoredAvatar } from '@/Avatar/avatarCore'
import { useStoredAvatar } from '@/Avatar/useStoredAvatar'
import { parseCollaborationIDSafely } from '@/Utils/CollaborationIDQR'
import { type ContactDiscoveryMode, useEditorBehavior } from '@/View/editorBehavior'
import { Subtitle, Text } from '../../../PreferencesComponents/Content'

type Match = { uuid: string; email: string; collaborationId: string; avatar?: string | null }
type Picker = { active: boolean; toggle: () => void; onAdded: (contact: TrustedContactInterface) => void }

type DiscoveryStatus = {
  policy: ContactDiscoveryMode
  mode: ContactDiscoveryMode
  avatarAllowed?: boolean
  avatarPublished?: boolean
  incoming: { senderUuid: string; email: string }[]
  matches: Match[]
}

const PATH = '/v1/users/me/contact-discovery'

function isDiscoveryMode(value: unknown): value is ContactDiscoveryMode {
  return value === 'off' || value === 'mutual' || value === 'approval' || value === 'open'
}

function isMatch(value: unknown): value is Match {
  const match = value as Partial<Match> | null
  return (
    typeof match?.uuid === 'string' &&
    typeof match.email === 'string' &&
    typeof match.collaborationId === 'string' &&
    (match.avatar == null || typeof match.avatar === 'string')
  )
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
    status.incoming.every((item) => typeof item?.senderUuid === 'string' && typeof item.email === 'string') &&
    Array.isArray(status.matches) &&
    status.matches.every(isMatch)
  )
}

export default function ContactDiscovery({ picker }: { picker?: Picker }) {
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
  const [directMatch, setDirectMatch] = useState<Match>()
  const [review, setReview] = useState<Match>()
  const pending = useRef(false)
  const lifetime = useRef<AbortController | undefined>(undefined)
  const accountUuid = application.sessions?.getUser?.()?.uuid

  useEffect(() => {
    setStatus(undefined)
    setDirectMatch(undefined)
    setReview(undefined)
    setEmail('')
    setWorkspace('')
    setAdded(new Set())
    setNotice('')
    setError('')
    setBusy(false)
    pending.current = false
    if (typeof application.httpOnlyJsonRequest !== 'function') {
      return
    }
    const controller = new AbortController()
    lifetime.current = controller
    void application
      .httpOnlyJsonRequest<unknown>('POST', PATH, { action: 'status' }, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted && response.ok && isDiscoveryStatus(response.data)) {
          setStatus(response.data)
        }
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [application, accountUuid])

  async function run(body: Record<string, unknown>) {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || pending.current) {
      return
    }
    pending.current = true
    setReview(undefined)
    setDirectMatch(undefined)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await application.httpOnlyJsonRequest<unknown>('POST', PATH, body, signal)
      if (signal.aborted) {
        return
      }
      if (!response.ok) {
        setError(response.status === 429 ? 'discoveryLimit' : 'discoveryUpdateFailed')
        return
      }
      if (body.action === 'request') {
        const result = response.data as { received?: unknown; match?: unknown } | undefined
        if (result?.received !== true) {
          setError('discoveryUnavailable')
          return
        }
        if (status?.policy === 'open' && result.match !== undefined) {
          const match = result.match
          if (
            !isMatch(match) ||
            match.email.trim().toLowerCase() !== email.trim().toLowerCase() ||
            parseCollaborationIDSafely(match.collaborationId)?.userUuid !== match.uuid
          ) {
            setError('contactVerificationFailed')
            return
          }
          setDirectMatch(match)
        } else {
          setNotice('discoveryRequestSaved')
        }
        setEmail('')
      } else if (isDiscoveryStatus(response.data)) {
        if (response.data.mode === 'off' || response.data.policy === 'off') {
          setEmail('')
          setWorkspace('')
        }
        setStatus(response.data)
      } else {
        setError('discoveryUnavailable')
      }
    } catch {
      if (!signal.aborted) {
        setError('discoveryUnavailable')
      }
    } finally {
      if (!signal.aborted) {
        pending.current = false
        setBusy(false)
      }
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

  async function addContact(match: Match) {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || pending.current || review !== match) {
      return
    }
    if (application.contacts.findContact(match.uuid)) {
      setReview(undefined)
      return
    }
    if (parseCollaborationIDSafely(match.collaborationId)?.userUuid !== match.uuid) {
      setError('contactVerificationFailed')
      return
    }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const contact = await application.contacts.addTrustedContactFromCollaborationID(
        match.collaborationId,
        match.email,
      )
      if (signal.aborted) {
        return
      }
      if (!contact) {
        setError('contactAddFailed')
        return
      }
      setAdded((previous) => new Set([...previous, match.uuid]))
      setReview(undefined)
      picker?.onAdded(contact)
    } catch {
      if (!signal.aborted) {
        setError('contactAddFailed')
      }
    } finally {
      if (!signal.aborted) {
        pending.current = false
        setBusy(false)
      }
    }
  }

  const paused = status?.policy === 'off' || policy.contactDiscovery === 'off'
  if (picker && (!picker.active || !status || paused || status.mode === 'off')) {
    if (picker.active) {
      return <Button small label={t('contactCollaborationIdLabel')} onClick={picker.toggle} />
    }
    return status && !paused && status.mode !== 'off' ? (
      <Button small label={t('addByEmail')} onClick={picker.toggle} />
    ) : null
  }
  if (!status || (paused && status.mode === 'off')) {
    return null
  }
  const matches = directMatch
    ? [directMatch, ...status.matches.filter((match) => match.uuid !== directMatch.uuid)]
    : status.matches
  const avatarsAllowed = !paused && status.avatarAllowed === true && policy.allowContactDiscoveryAvatars !== false
  return (
    <div className="border-border mt-4 space-y-3 rounded-lg border p-3">
      {picker ? (
        <Button small label={t('contactCollaborationIdLabel')} disabled={busy} onClick={picker.toggle} />
      ) : (
        <h3 data-settings-section="" className="font-semibold">
          {t('discoveryTitle')}
        </h3>
      )}
      {paused ? (
        <>
          <Text>{t('discoveryPaused')}</Text>
          <Button small label={t('disableDiscovery')} disabled={busy} onClick={() => void configure('off')} />
          {error && <p role="alert">{t(error)}</p>}
        </>
      ) : (
        <>
          {!picker && (
            <label className="flex flex-col gap-1">
              {t('discoveryAudience')}
              <select
                className="border-border bg-default w-full rounded border p-2"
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
                {(status.policy === 'approval' || status.policy === 'open') && (
                  <option value="approval">{t('discoveryApproval')}</option>
                )}
                {status.policy === 'open' && <option value="open">{t('discoveryOpen')}</option>}
              </select>
            </label>
          )}
          {status.mode !== 'off' && (
            <>
              <Text>{t('discoveryHelp')}</Text>
              <form
                autoComplete="off"
                className="flex flex-wrap items-end gap-2"
                onChange={() => {
                  setDirectMatch(undefined)
                  setReview(undefined)
                  setNotice('')
                  setError('')
                }}
                onSubmit={(event) => {
                  event.preventDefault()
                  if (event.currentTarget.checkValidity()) {
                    void run({
                      action: 'request',
                      email: email.trim(),
                      ...(workspace.trim() && { workspace: workspace.trim() }),
                    })
                  }
                }}
              >
                <label className="flex min-w-0 grow flex-col gap-1">
                  {t('accountEmail')}
                  <input
                    type="email"
                    disabled={busy}
                    maxLength={254}
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="border-border bg-default rounded border p-1"
                  />
                </label>
                <label className="flex min-w-0 grow flex-col gap-1">
                  {t('optionalWorkspace')}
                  <input
                    disabled={busy}
                    maxLength={255}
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
              {!picker &&
                status.incoming.map((request) => (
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
              {matches.map((match) => (
                <div key={match.uuid} className="border-border flex flex-wrap items-center gap-2 rounded-lg border p-3">
                  <AvatarBadge
                    email={match.email}
                    image={avatarsAllowed ? normalizeStoredAvatar(match.avatar) : null}
                  />
                  <bdi className="min-w-0 grow break-all">{match.email}</bdi>
                  {review === match ? (
                    <div className="w-full space-y-2">
                      <Text>{t('verifyBeforeAdding')}</Text>
                      <code dir="ltr" className="bg-contrast block rounded p-2 text-xs break-all">
                        {match.collaborationId}
                      </code>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          small
                          primary
                          label={t('addContact')}
                          disabled={busy}
                          onClick={() => void addContact(match)}
                        />
                        <Button small label={t('common:cancel')} disabled={busy} onClick={() => setReview(undefined)} />
                      </div>
                    </div>
                  ) : (
                    <Button
                      small
                      label={
                        added.has(match.uuid) || application.contacts.findContact(match.uuid)
                          ? t('added')
                          : t('addToContacts')
                      }
                      disabled={busy || added.has(match.uuid) || Boolean(application.contacts.findContact(match.uuid))}
                      onClick={() => {
                        if (parseCollaborationIDSafely(match.collaborationId)?.userUuid !== match.uuid) {
                          setError('contactVerificationFailed')
                          return
                        }
                        setError('')
                        setReview(match)
                      }}
                    />
                  )}
                </div>
              ))}
            </>
          )}
          {notice && <p role="status">{t(notice)}</p>}
          {error && <p role="alert">{t(error)}</p>}
        </>
      )}
      {!picker && status.mode !== 'off' && (avatarsAllowed || status.avatarPublished) && (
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
