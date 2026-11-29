import { Repository } from 'typeorm'
import { readFromPrimary } from './readFromPrimary'
import { TypeORMNotification } from './TypeORMNotification'

/** Each EXISTS can stop on the first recipient index entry, regardless of the
 * size of the recipient's history. Only an explicit zero can skip a reader. */
export function createSyncRecipientPresenceReader(repository: Repository<TypeORMNotification>) {
  return (userUuid: string) =>
    readFromPrimary(repository, async (runner) => {
      const [row] = await (runner ?? repository).query(
        `SELECT EXISTS (SELECT 1 FROM shared_vault_invites WHERE user_uuid = ?) AS invites,
                EXISTS (SELECT 1 FROM messages WHERE recipient_uuid = ?) AS messages,
                EXISTS (SELECT 1 FROM notifications WHERE user_uuid = ?) AS notifications`,
        [userUuid, userUuid, userUuid],
      )
      return {
        invites: String(row.invites) !== '0',
        messages: String(row.messages) !== '0',
        notifications: String(row.notifications) !== '0',
      }
    })
}
