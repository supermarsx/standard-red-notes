import { KeyParamsData } from '@standardnotes/responses'
import { safeErrorLogMetadata, MapperInterface } from '@standardrednotes/domain-core'
import { Logger } from 'winston'

import { Item } from '../../Domain/Item/Item'
import {
  WebDAVBackupArtifactIdentity,
  WebDAVBackupDestination,
  WebDAVItemBackupServiceInterface,
} from '../../Domain/Item/WebDAVItemBackupServiceInterface'
import { ItemHttpRepresentation } from '../../Mapping/Http/ItemHttpRepresentation'
import { WebDAVClientInterface } from './WebDAVClientInterface'

/**
 * Standard Red Notes: uploads the user's ALREADY end-to-end encrypted items to a
 * Nextcloud instance over WebDAV. Mirrors S3ItemBackupService's payload shape
 * (items + auth_params) but writes to a per-user Nextcloud destination via an
 * injected WebDAVClientInterface (mockable for tests).
 *
 * HONESTY / WHAT IS EXPOSED:
 *  - PROTECTED: note content -- the items written are the same ciphertext the server
 *    already holds. Nextcloud cannot read them without the user's account password.
 *  - EXPOSED: the app password (stored server-side to authenticate the upload), and
 *    upload metadata (timing + file size) are visible to whoever controls the server
 *    and/or the Nextcloud instance.
 */
export class WebDAVItemBackupService implements WebDAVItemBackupServiceInterface {
  constructor(
    private httpMapper: MapperInterface<Item, ItemHttpRepresentation>,
    private webDAVClient: WebDAVClientInterface,
    private logger: Logger,
  ) {}

  async uploadBackup(
    items: Item[],
    authParams: KeyParamsData,
    destination: WebDAVBackupDestination,
    artifactIdentity?: WebDAVBackupArtifactIdentity,
  ): Promise<string | null> {
    const username = destination.username?.trim()
    if (!destination.url?.trim() || !destination.appPassword?.trim() || !username) {
      this.logger.warn('Nextcloud WebDAV backup has incomplete destination settings. Skipping.')

      return null
    }

    const itemProjections: ItemHttpRepresentation[] = items.map((item) => this.httpMapper.toProjection(item))

    const contents = JSON.stringify({
      items: itemProjections,
      auth_params: authParams,
    })

    const dateOnly = artifactIdentity?.artifactDate ?? new Date().toISOString().substring(0, 10)
    if (!this.isValidArtifactDate(dateOnly)) {
      this.logger.warn('Nextcloud WebDAV backup has an invalid artifact date. Skipping.')

      return null
    }
    const fileName = `SN-Data-${dateOnly}.json`

    try {
      await this.webDAVClient.putFile(
        {
          url: destination.url,
          username,
          appPassword: destination.appPassword,
          folder: destination.folder,
          fileName,
        },
        contents,
      )

      return fileName
    } catch (error) {
      // Errors are logged and swallowed so a single user's failed upload never
      // crashes the batch job. The app password is never logged.
      this.logger.error('Could not upload Nextcloud WebDAV backup.', safeErrorLogMetadata(error))

      return null
    }
  }

  private isValidArtifactDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false
    }

    const parsed = new Date(`${value}T00:00:00.000Z`)

    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().substring(0, 10) === value
  }
}
