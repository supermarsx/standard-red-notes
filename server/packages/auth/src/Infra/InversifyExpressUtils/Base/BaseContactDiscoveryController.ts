import { ControllerContainerInterface } from '@standardrednotes/domain-core'
import { Request, Response } from 'express'
import { BaseHttpController, results } from 'inversify-express-utils'
import { DataSource, EntityManager } from 'typeorm'
import { isContactDiscoveryAvatar } from '../../../Domain/ContactDiscovery/ContactDiscoveryAvatar'
import { ServerSettingsOverlayReader } from '../../FS/ServerSettingsOverlayReader'
import { runAuthTypeORMTransaction } from '../../TypeORM/AuthTypeORMTransactionCoordinator'
import { ResponseLocals } from '../ResponseLocals'

const DAY_MS = 86_400_000
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function validOwnId(value: unknown, userUuid: string): value is string {
  if (typeof value !== 'string' || value.length > 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return false
  }
  const [version, uuid, encryption, signing, extra] = Buffer.from(value, 'base64').toString('utf8').split(':')
  const publicKey = /^[\w+/=.-]{16,256}$/
  return (
    version === '1' &&
    uuid === userUuid &&
    publicKey.test(encryption ?? '') &&
    publicKey.test(signing ?? '') &&
    extra === undefined
  )
}

export class BaseContactDiscoveryController extends BaseHttpController {
  constructor(
    private readonly source: DataSource,
    private readonly settings: ServerSettingsOverlayReader,
    controllers?: ControllerContainerInterface,
  ) {
    super()
    controllers?.register('auth.contactDiscovery', this.contactDiscovery.bind(this))
  }

  async contactDiscovery(request: Request, response: Response): Promise<results.JsonResult> {
    response.setHeader('Cache-Control', 'no-store')
    const locals = response.locals as ResponseLocals
    const uuid = locals.user?.uuid
    if (!uuid || locals.readOnlyAccess || locals.session?.readonly_access) {
      return this.json({ error: { message: 'A full account session is required.' } }, 403)
    }
    const { mode: policy, allowAvatars } = await this.settings.contactDiscovery()
    const avatarAllowed = policy !== 'off' && allowAvatars
    const body = request.body as Record<string, unknown> | undefined
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return this.invalid()
    }
    const revokingAvatar = body.action === 'avatar' && body.avatar === null
    if (
      policy === 'off' &&
      body.action !== 'status' &&
      !(body.action === 'configure' && body.mode === 'off') &&
      !revokingAvatar
    ) {
      return this.json({ error: { message: 'Contact discovery is disabled by the administrator.' } }, 403)
    }
    const run = async (manager: EntityManager) => {
      if (body.action === 'configure') {
        if (body.mode === 'off') {
          await manager.query(
            "UPDATE contact_discovery_profiles SET mode = 'off', collaboration_id = '', avatar_data = NULL WHERE user_uuid = ?",
            [uuid],
          )
          await manager.query('DELETE FROM contact_discovery_requests WHERE sender_uuid = ? OR recipient_uuid = ?', [
            uuid,
            uuid,
          ])
          return this.json({ policy, mode: 'off', avatarAllowed, avatarPublished: false, incoming: [], matches: [] })
        }
        if (
          (body.mode !== 'mutual' &&
            !(body.mode === 'approval' && (policy === 'approval' || policy === 'open')) &&
            !(body.mode === 'open' && policy === 'open')) ||
          !validOwnId(body.collaborationId, uuid)
        ) {
          return this.invalid()
        }
        const upsert =
          this.source.options.type === 'better-sqlite3'
            ? 'ON CONFLICT(user_uuid) DO UPDATE SET mode = excluded.mode, collaboration_id = excluded.collaboration_id'
            : 'ON DUPLICATE KEY UPDATE mode = VALUES(mode), collaboration_id = VALUES(collaboration_id)'
        await manager.query(
          `INSERT INTO contact_discovery_profiles (user_uuid, mode, collaboration_id) VALUES (?, ?, ?) ${upsert}`,
          [uuid, body.mode, body.collaborationId],
        )
      }

      if (body.action === 'avatar') {
        if (revokingAvatar) {
          await manager.query('UPDATE contact_discovery_profiles SET avatar_data = NULL WHERE user_uuid = ?', [uuid])
        } else {
          if (!avatarAllowed) {
            return this.json({ error: { message: 'Contact profile pictures are disabled by the administrator.' } }, 403)
          }
          if (!isContactDiscoveryAvatar(body.avatar)) {
            return this.invalid()
          }
          await manager.query(
            "UPDATE contact_discovery_profiles SET avatar_data = ? WHERE user_uuid = ? AND mode <> 'off'",
            [body.avatar, uuid],
          )
        }
      }
      const supportsRowLocks = this.source.options.type !== 'better-sqlite3'
      const lock = supportsRowLocks && (body.action === 'approve' || body.action === 'decline') ? ' FOR UPDATE' : ''
      const [profile] = await manager.query(
        'SELECT mode, attempts, attempt_day, avatar_data IS NOT NULL AS avatarPublished FROM contact_discovery_profiles WHERE user_uuid = ?' +
          lock,
        [uuid],
      )
      const selected = profile?.mode ?? 'off'
      const mode =
        selected === 'off' || policy === 'off'
          ? 'off'
          : policy === 'mutual'
            ? 'mutual'
            : selected === 'open' && policy === 'approval'
              ? 'approval'
              : selected
      const ownStatus = { policy, mode, avatarAllowed, avatarPublished: Number(profile?.avatarPublished) === 1 }
      if (body.action === 'avatar' && !revokingAvatar && mode === 'off') {
        return this.json({ error: { message: 'Enable contact discovery first.' } }, 403)
      }
      if (body.action === 'status' || body.action === 'configure' || body.action === 'avatar') {
        const visible = policy !== 'off' && mode !== 'off'
        return this.json({
          ...ownStatus,
          ...(visible ? await this.list(manager, uuid, mode, policy, avatarAllowed) : { incoming: [], matches: [] }),
        })
      }
      if (mode === 'off') {
        return this.json({ error: { message: 'Enable contact discovery first.' } }, 403)
      }
      if (body.action === 'request') {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        const workspace = typeof body.workspace === 'string' ? body.workspace.trim().toLowerCase() : 'default'
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || !/^[a-z0-9_-]{1,255}$/.test(workspace)) {
          return this.invalid()
        }
        const [target] = await manager.query(
          'SELECT uuid FROM users WHERE email = ? AND workspace_identifier = ? AND uuid <> ? LIMIT 1',
          [email, workspace, uuid],
        )
        // Lock both profiles in UUID order so reciprocal requests can be submitted concurrently.
        const peers: { user_uuid: string; mode: string; attempts: number | string; attempt_day: number | string }[] =
          await manager.query(
            'SELECT user_uuid, mode, attempts, attempt_day FROM contact_discovery_profiles WHERE user_uuid IN (?, ?) ORDER BY user_uuid' +
              (supportsRowLocks ? ' FOR UPDATE' : ''),
            [uuid, target?.uuid ?? uuid].sort(),
          )
        const sender = peers.find((peer) => peer.user_uuid === uuid)
        if (!sender || sender.mode === 'off') {
          return this.json({ error: { message: 'Enable contact discovery first.' } }, 403)
        }
        const day = Math.floor(Date.now() / DAY_MS)
        const attempts = Number(sender.attempt_day) === day ? Number(sender.attempts) : 0
        if (attempts >= 30) {
          return this.json({ error: { message: 'Daily contact request limit reached.' } }, 429)
        }
        await manager.query('UPDATE contact_discovery_profiles SET attempts = ?, attempt_day = ? WHERE user_uuid = ?', [
          attempts + 1,
          day,
          uuid,
        ])
        if (target && peers.some((peer) => peer.user_uuid === target.uuid && peer.mode !== 'off')) {
          // Only a new exact lookup can expose an open contact. Never unlock
          // old requests in bulk or expose the requester's identity to the target.
          if (policy === 'open' && peers.some((peer) => peer.user_uuid === target.uuid && peer.mode === 'open')) {
            const [match] = await manager.query(
              `SELECT u.uuid, u.email, p.collaboration_id AS collaborationId` +
                (avatarAllowed ? ', p.avatar_data AS avatar' : '') +
                ` FROM users u JOIN contact_discovery_profiles p ON p.user_uuid = u.uuid
                 WHERE u.uuid = ? AND u.email = ? AND u.workspace_identifier = ? AND p.mode = 'open'`,
              [target.uuid, email, workspace],
            )
            if (match && validOwnId(match.collaborationId, target.uuid)) {
              return this.json({ received: true, match }, 202)
            }
            return this.json({ received: true }, 202)
          }
          const insert = this.source.options.type === 'better-sqlite3' ? 'INSERT OR IGNORE' : 'INSERT IGNORE'
          await manager.query(
            `${insert} INTO contact_discovery_requests (sender_uuid, recipient_uuid, state, created_at) VALUES (?, ?, 'pending', ?)`,
            [uuid, target.uuid, Date.now()],
          )
        }
        // A caller learns neither whether the address exists nor whether they can request it.
        return this.json({ received: true }, 202)
      }
      if (
        (body.action === 'approve' || body.action === 'decline') &&
        typeof body.senderUuid === 'string' &&
        UUID.test(body.senderUuid)
      ) {
        if (mode !== 'approval' || (policy !== 'approval' && policy !== 'open')) {
          return this.invalid()
        }
        await manager.query(
          "UPDATE contact_discovery_requests SET state = ? WHERE sender_uuid = ? AND recipient_uuid = ? AND state = 'pending'",
          [body.action === 'approve' ? 'approved' : 'declined', body.senderUuid, uuid],
        )
        return this.json({ ...ownStatus, ...(await this.list(manager, uuid, mode, policy, avatarAllowed)) })
      }
      return this.invalid()
    }
    // A reciprocal request can update these profiles while this transaction is
    // waiting for their locks. The locked read must see the new attempt counts.
    if (body.action === 'request' && (this.source.options.type === 'mysql' || this.source.options.type === 'mariadb')) {
      return runAuthTypeORMTransaction(this.source, run, 'READ COMMITTED')
    }
    return runAuthTypeORMTransaction(this.source, run)
  }

  private async list(manager: EntityManager, uuid: string, mode: string, policy: string, avatarAllowed: boolean) {
    const incoming =
      mode === 'approval'
        ? await manager.query(
            `SELECT u.uuid AS senderUuid, u.email FROM contact_discovery_requests r
       JOIN users u ON u.uuid = r.sender_uuid JOIN contact_discovery_profiles p ON p.user_uuid = r.sender_uuid
       WHERE r.recipient_uuid = ? AND r.state = 'pending' AND p.mode <> 'off' ORDER BY r.created_at DESC LIMIT 100`,
            [uuid],
          )
        : []
    const matches = await manager.query(
      `SELECT DISTINCT u.uuid, u.email, p.collaboration_id AS collaborationId${avatarAllowed ? ', p.avatar_data AS avatar' : ''}
       FROM contact_discovery_requests r
       JOIN users u ON u.uuid = CASE WHEN r.sender_uuid = ? THEN r.recipient_uuid ELSE r.sender_uuid END
       JOIN contact_discovery_profiles p ON p.user_uuid = u.uuid
       LEFT JOIN contact_discovery_requests reverse_request ON reverse_request.sender_uuid = r.recipient_uuid
         AND reverse_request.recipient_uuid = r.sender_uuid
       WHERE (r.sender_uuid = ? OR r.recipient_uuid = ?) AND p.mode <> 'off' AND
         ((? IN ('approval', 'open') AND p.mode IN ('approval', 'open') AND r.state = 'approved') OR
           (r.state IN ('pending', 'approved') AND reverse_request.state IN ('pending', 'approved')))
       ORDER BY u.email, u.uuid LIMIT 100`,
      [uuid, uuid, uuid, policy],
    )
    return { incoming, matches }
  }

  private invalid(): results.JsonResult {
    return this.json({ error: { message: 'Invalid contact discovery request.' } }, 400)
  }
}
