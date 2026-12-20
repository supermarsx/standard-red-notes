import {
  safeErrorLogMetadata,
  ControllerContainerInterface,
  MapperInterface,
  RoleName,
  Validator,
} from '@standardrednotes/domain-core'
import { BaseHttpController, results } from 'inversify-express-utils'
import { Request, Response } from 'express'
import { HttpStatusCode } from '@standardnotes/responses'

import { Item } from '../../../Domain/Item/Item'
import { SyncResponseFactoryResolverInterface } from '../../../Domain/Item/SyncResponse/SyncResponseFactoryResolverInterface'
import { CheckIntegrity } from '../../../Domain/UseCase/Syncing/CheckIntegrity/CheckIntegrity'
import { GetItem } from '../../../Domain/UseCase/Syncing/GetItem/GetItem'
import { AuthorizeCollaborationAccess } from '../../../Domain/UseCase/Syncing/AuthorizeCollaborationAccess/AuthorizeCollaborationAccess'
import { ApiVersion } from '../../../Domain/Api/ApiVersion'
import { usesModernSyncResponse } from '../../../Domain/Api/ModernSyncResponse'
import { SyncItems } from '../../../Domain/UseCase/Syncing/SyncItems/SyncItems'
import { ItemHttpRepresentation } from '../../../Mapping/Http/ItemHttpRepresentation'
import { ItemHash } from '../../../Domain/Item/ItemHash'
import { CheckForTrafficAbuse } from '../../../Domain/UseCase/Syncing/CheckForTrafficAbuse/CheckForTrafficAbuse'
import { Metric } from '../../../Domain/Metrics/Metric'
import { Logger } from 'winston'
import { ResponseLocals } from '../ResponseLocals'
import { mcpResourceScope } from '@standardrednotes/security'
import { ExecuteSyncCommand } from '../../../Domain/SyncCommand/ExecuteSyncCommand'
import { GetSyncCommandStatus } from '../../../Domain/SyncCommand/GetSyncCommandStatus'
import { GetUserStorageUsage } from '../../../Domain/UseCase/Syncing/GetUserStorageUsage/GetUserStorageUsage'
import { GetUsersStorageUsage } from '../../../Domain/UseCase/Syncing/GetUsersStorageUsage/GetUsersStorageUsage'
import { SyncCommandMetadata, SyncCommandProtocolError } from '../../../Domain/SyncCommand/SyncCommandTypes'
import { SyncResponse20200115 } from '../../../Domain/Item/SyncResponse/SyncResponse20200115'
import { SQLCollaborationSaveFence, type CollaborationSaveWriteContext } from '../../TypeORM/SQLCollaborationSaveFence'

/**
 * Standard Red Notes: the most accounts one admin storage-usage request may name.
 *
 * It is the auth admin user list's own `MAX_LIMIT`, deliberately: the caller for
 * this endpoint is a report over a page of that list, and a cap smaller than the
 * page it has to describe would silently truncate the report. A cap larger than it
 * would admit a request no legitimate caller can make.
 */
export const ADMIN_STORAGE_USAGE_MAX_USERS = 1500

export class BaseItemsController extends BaseHttpController {
  constructor(
    protected checkForTrafficAbuse: CheckForTrafficAbuse,
    protected syncItems: SyncItems,
    protected checkIntegrity: CheckIntegrity,
    protected getItem: GetItem,
    protected itemHttpMapper: MapperInterface<Item, ItemHttpRepresentation>,
    protected syncResponseFactoryResolver: SyncResponseFactoryResolverInterface,
    protected logger: Logger,
    protected strictAbuseProtection: boolean,
    protected itemOperationsAbuseTimeframeLengthInMinutes: number,
    protected itemOperationsAbuseThreshold: number,
    protected freeUsersItemOperationsAbuseThreshold: number,
    protected payloadSizeAbuseThreshold: number,
    protected freeUsersPayloadSizeAbuseThreshold: number,
    protected payloadSizeAbuseTimeframeLengthInMinutes: number,
    private controllerContainer?: ControllerContainerInterface,
    // Standard Red Notes: optional so existing constructions/specs keep their
    // arity; the collaboration-authorization endpoint requires it and fails
    // CLOSED (denies) when it is absent.
    protected authorizeCollaborationAccess?: AuthorizeCollaborationAccess,
    protected executeSyncCommand?: ExecuteSyncCommand,
    protected getSyncCommandStatusUseCase?: GetSyncCommandStatus,
    // Standard Red Notes: optional for the same reason as the three above — every
    // existing construction and spec keeps its arity. The storage-usage endpoint
    // answers 503 rather than a fabricated figure when it is absent, because an
    // unwired dependency must never look like an account holding nothing.
    protected getUserStorageUsage?: GetUserStorageUsage,
    // Standard Red Notes: optional for the same reason as the four above. The
    // admin storage-usage endpoint answers 503 rather than a fabricated figure
    // when it is absent — an unwired dependency must never look like a fleet of
    // accounts holding nothing.
    protected getUsersStorageUsage?: GetUsersStorageUsage,
    protected collaborationSaveFence?: SQLCollaborationSaveFence,
  ) {
    super()

    if (this.controllerContainer !== undefined) {
      this.controllerContainer.register('sync.items.sync', this.sync.bind(this))
      this.controllerContainer.register('sync.items.check_integrity', this.checkItemsIntegrity.bind(this))
      this.controllerContainer.register('sync.items.get_item', this.getSingleItem.bind(this))
      this.controllerContainer.register('sync.items.sync_command_status', this.getSyncCommandStatus.bind(this))
      this.controllerContainer.register('sync.items.authorize_collaboration', this.authorizeCollaboration.bind(this))
      // Standard Red Notes: WITHOUT THIS LINE the endpoint is dead on every
      // single-container deployment while the build, the route table and the HTTP
      // topology all stay green — the gateway resolves a method identifier the
      // container has never heard of and answers "Method not found". This repo has
      // shipped that exact gap before.
      this.controllerContainer.register('sync.items.storage_usage_for_user', this.getAccountStorageUsage.bind(this))
      this.controllerContainer.register('sync.items.storage_usage', this.getStorageUsage.bind(this))
      // Standard Red Notes: and WITHOUT THIS LINE the admin per-user space report
      // is dead on every single-container deployment for exactly the same reason
      // as the line above it — which is the deployment mode this project ships by
      // default, so the gap would be the normal case rather than the edge one.
      this.controllerContainer.register('sync.items.storage_usage_for_users', this.getStorageUsageForUsers.bind(this))
    }
  }

  /**
   * Standard Red Notes: answer "may the authenticated user collaborate on this
   * note over the realtime relay?" Used by the api-gateway to decide whether to
   * mint a collaboration-room capability. Reuses AuthorizeCollaborationAccess
   * (write-capable owner or shared-vault editor). FAILS CLOSED: any missing
   * dependency, invalid input, read-only session, use-case failure or thrown
   * error resolves to `{ authorized: false }`. An allow includes the canonical
   * encrypted item's server updated-at revision used by the bootstrap freshness
   * barrier; denial never exposes it.
   */
  async authorizeCollaboration(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    try {
      if (this.authorizeCollaborationAccess === undefined) {
        return this.json({ authorized: false }, HttpStatusCode.Success)
      }

      const itemUuid = (request.body as { itemUuid?: unknown })?.itemUuid
      if (typeof itemUuid !== 'string' || itemUuid.length === 0) {
        return this.json({ authorized: false }, HttpStatusCode.Success)
      }

      const result = await this.authorizeCollaborationAccess.execute({
        userUuid: locals.user.uuid,
        itemUuid,
        readOnlyAccess: locals.readOnlyAccess === true,
      })

      if (result.isFailed()) {
        return this.json({ authorized: false }, HttpStatusCode.Success)
      }

      return this.json(result.getValue(), HttpStatusCode.Success)
    } catch (error) {
      this.logger.error('Collaboration authorization check failed.', {
        ...safeErrorLogMetadata(error),
        userId: locals.user?.uuid,
      })

      return this.json({ authorized: false }, HttpStatusCode.Success)
    }
  }

  async sync(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals
    const commandMetadata = this.resolveSyncCommandMetadata(request)
    let resource
    try {
      resource = locals.mcpScope && mcpResourceScope(locals.mcpScope)
    } catch {
      return this.json({ error: { message: 'Invalid MCP scope' } }, 403)
    }
    // Stored command responses predate scope checks and must not be replayed.
    if (
      resource &&
      (!locals.session ||
        ('legacyVaultRead' in resource && locals.mcpScope?.access !== 'read') ||
        commandMetadata !== undefined ||
        request.body.collaboration_save_fences !== undefined)
    ) {
      return this.json({ error: { message: 'Scoped MCP sessions require ordinary item sync' } }, 403)
    }
    if (commandMetadata instanceof SyncCommandProtocolError) {
      return this.syncCommandError(response, commandMetadata)
    }
    let collaborationSaveFence: CollaborationSaveWriteContext | undefined
    try {
      if (request.body.collaboration_save_fences !== undefined && !this.collaborationSaveFence) {
        throw new SyncCommandProtocolError(
          'collaboration_save_fence_unavailable',
          'The collaboration saver is unavailable.',
          503,
        )
      }
      collaborationSaveFence = this.collaborationSaveFence?.readWriteContext(request.body, locals.user.uuid)
    } catch (error) {
      if (error instanceof SyncCommandProtocolError) {
        return this.syncCommandError(response, error)
      }
      throw error
    }
    if (commandMetadata === undefined) {
      const abuseError = await this.trafficAbuseError(locals)
      if (abuseError) {
        return this.json({ error: { message: abuseError.message } }, abuseError.httpStatus)
      }
    }

    const itemHashes: ItemHash[] = []
    if (
      resource &&
      (('items' in request.body && !Array.isArray(request.body.items)) ||
        ('shared_vault_uuids' in request.body && !Array.isArray(request.body.shared_vault_uuids)))
    ) {
      return this.json({ error: { message: 'Invalid scoped sync request' } }, 400)
    }
    if (
      resource &&
      request.body.items?.length &&
      (resource.folderScoped ||
        locals.mcpScope?.sharedVaultUuid ||
        locals.mcpScope?.access !== 'write' ||
        locals.readOnlyAccess ||
        locals.session?.readonly_access)
    ) {
      return this.json({ error: { message: 'Scoped MCP write denied' } }, 403)
    }
    if ('items' in request.body) {
      for (const itemHashInput of request.body.items) {
        const itemHashOrError = ItemHash.create({
          ...itemHashInput,
          user_uuid: locals.user.uuid,
          key_system_identifier: itemHashInput.key_system_identifier ?? null,
          shared_vault_uuid: itemHashInput.shared_vault_uuid ?? null,
        })

        if (itemHashOrError.isFailed()) {
          return this.json({ error: { message: itemHashOrError.getError() } }, HttpStatusCode.BadRequest)
        }

        itemHashes.push(itemHashOrError.getValue())
      }
    }

    let sharedVaultUuids: string[] | undefined = undefined
    if ('shared_vault_uuids' in request.body) {
      const sharedVaultUuidsValidation = Validator.isNotEmpty(request.body.shared_vault_uuids)
      if (!sharedVaultUuidsValidation.isFailed()) {
        sharedVaultUuids = request.body.shared_vault_uuids
      }
    }

    const syncDto = {
      ...(resource?.vaultSystemIdentifier && { mcpVault: resource }),
      userUuid: locals.user.uuid,
      itemHashes,
      computeIntegrityHash: request.body.compute_integrity === true,
      syncToken: request.body.sync_token,
      cursorToken: request.body.cursor_token,
      limit: request.body.limit,
      contentType: request.body.content_type,
      apiVersion: request.body.api ?? ApiVersion.v20161215,
      snjsVersion: request.headers['x-snjs-version'] as string,
      readOnlyAccess:
        locals.readOnlyAccess ||
        !!(
          resource &&
          (resource.folderScoped || locals.mcpScope?.access !== 'write' || locals.session?.readonly_access)
        ),
      sessionUuid: locals.session ? locals.session.uuid : null,
      sharedVaultUuids,
      isFreeUser: locals.isFreeUser,
      hasContentLimit: !!locals.hasContentLimit,
      // Standard Red Notes: per-user live-sync gating. Absent ⇒ enabled.
      liveSyncEnabled: locals.liveSyncEnabled !== false,
      collaborationSaveFence,
      // Standard Red Notes: SHADOW-BAN — silently degrade this user's sync.
      shadowBanned: locals.shadowBanned === true,
    }

    if (commandMetadata !== undefined) {
      if (!this.executeSyncCommand) {
        return this.syncCommandError(
          response,
          new SyncCommandProtocolError(
            'sync_command_execution_failed',
            'Durable sync command execution is temporarily unavailable.',
            503,
          ),
        )
      }
      if (!usesModernSyncResponse(request.body.api)) {
        return this.syncCommandError(
          response,
          new SyncCommandProtocolError(
            'invalid_sync_command_metadata',
            'Durable sync commands require a supported modern sync API version.',
          ),
        )
      }

      try {
        const result = await this.executeSyncCommand.execute<SyncResponse20200115>({
          userUuid: locals.user.uuid,
          sessionUuid: locals.session ? locals.session.uuid : null,
          metadata: commandMetadata,
          canonicalPayload: this.logicalSyncPayload(request.body as Record<string, unknown>),
          beforeExecute: async () => {
            const abuseError = await this.trafficAbuseError(locals)
            if (abuseError) {
              throw abuseError
            }
          },
          execute: async () => {
            const syncResult = await this.syncItems.execute(syncDto)
            if (syncResult.isFailed()) {
              throw new SyncCommandProtocolError('sync_command_rejected', syncResult.getError(), 400)
            }

            return (await this.syncResponseFactoryResolver
              .resolveSyncResponseFactoryVersion(request.body.api)
              .createResponse(syncResult.getValue())) as SyncResponse20200115
          },
        })

        response.setHeader('X-Sync-Command-Status', 'committed')
        response.setHeader('X-Sync-Command-Replayed', result.replayed ? 'true' : 'false')

        return this.json(result.response)
      } catch (error) {
        if (error instanceof SyncCommandProtocolError) {
          return this.syncCommandError(response, error)
        }

        this.logger.error('Durable sync command execution failed.', {
          ...safeErrorLogMetadata(error),
          userId: locals.user.uuid,
        })
        return this.syncCommandError(
          response,
          new SyncCommandProtocolError(
            'sync_command_execution_failed',
            'Durable sync command execution failed. It is safe to retry with the same command metadata.',
            503,
          ),
        )
      }
    }

    let syncResult: Awaited<ReturnType<SyncItems['execute']>>
    try {
      syncResult = await this.syncItems.execute(syncDto)
    } catch (error) {
      if (error instanceof SyncCommandProtocolError) {
        return this.syncCommandError(response, error)
      }
      throw error
    }
    if (syncResult.isFailed()) {
      return this.json({ error: { message: syncResult.getError() } }, HttpStatusCode.BadRequest)
    }

    const syncResponse = await this.syncResponseFactoryResolver
      .resolveSyncResponseFactoryVersion(request.body.api)
      .createResponse(syncResult.getValue())

    return this.json(syncResponse)
  }

  async getSyncCommandStatus(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals
    if (!this.getSyncCommandStatusUseCase) {
      return this.syncCommandError(
        response,
        new SyncCommandProtocolError(
          'sync_command_execution_failed',
          'Sync command status is temporarily unavailable.',
          503,
        ),
      )
    }

    try {
      const digest = this.singleHeader(request.headers['x-sync-command-digest'], 'digest')
      const result = await this.getSyncCommandStatusUseCase.execute({
        userUuid: locals.user.uuid,
        sessionUuid: locals.session ? locals.session.uuid : null,
        commandId: request.params.commandId as string,
        requestDigest: digest,
      })

      return this.json(result)
    } catch (error) {
      if (error instanceof SyncCommandProtocolError) {
        return this.syncCommandError(response, error)
      }

      this.logger.error('Sync command status lookup failed.', {
        ...safeErrorLogMetadata(error),
        userId: locals.user.uuid,
      })
      return this.syncCommandError(
        response,
        new SyncCommandProtocolError(
          'sync_command_execution_failed',
          'Sync command status is temporarily unavailable.',
          503,
        ),
      )
    }
  }

  async checkItemsIntegrity(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    let integrityPayloads = []
    if ('integrityPayloads' in request.body) {
      integrityPayloads = request.body.integrityPayloads
    }

    const result = await this.checkIntegrity.execute({
      userUuid: locals.user.uuid,
      integrityPayloads,
    })

    if (result.isFailed()) {
      return this.json({ error: { message: result.getError() } }, HttpStatusCode.BadRequest)
    }

    return this.json({
      mismatches: result.getValue(),
    })
  }

  /**
   * Standard Red Notes: this account's own stored item payload, in bytes.
   *
   * Scoped to `response.locals.user.uuid` and to nothing else — there is no
   * parameter on this route and no body is read, so no session can ask about
   * another account. The answer carries the measured bytes plus the two counts
   * that say whether the figure is COMPLETE, because a sum over rows that carry no
   * size is a floor and not a total, and a client handed only the number would
   * print it as one.
   *
   * Answers 503, never a zero, when the use case is not wired or the read fails:
   * "we could not measure it" and "there is nothing stored" are different facts and
   * the pane that consumes this is built entirely around keeping them apart.
   */
  async getAccountStorageUsage(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals
    if (!locals.roles?.some((role) => role.name === RoleName.NAMES.AdminUser)) {
      return this.json({ error: { message: 'Admin role required.' } }, 403)
    }
    if (!this.getUserStorageUsage) {
      return this.json({ error: { message: 'Storage usage unavailable.' } }, 503)
    }
    try {
      const result = await this.getUserStorageUsage.execute({ userUuid: request.params.userUuid as string })
      if (result.isFailed()) {
        return this.json({ error: { message: result.getError() } }, 400)
      }
      const usage = result.getValue()
      return this.json({
        itemBytesUsed: usage.sizedBytes,
        itemsMeasured: usage.sizedItems,
        itemsUnmeasured: usage.unsizedItems,
        ...(usage.components
          ? {
              totalBytesUsed: usage.totalBytesUsed,
              complete: usage.complete,
              measuredAt: usage.measuredAt,
              components: usage.components,
            }
          : {}),
      })
    } catch {
      return this.json({ error: { message: 'Storage usage could not be read.' } }, 503)
    }
  }

  async getStorageUsage(_request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    if (this.getUserStorageUsage === undefined) {
      return this.json(
        { error: { message: 'Storage usage is not available on this server.' } },
        // 503 as a literal: the server's pinned @standardnotes/responses has no
        // ServiceUnavailable member, and `SyncCommandProtocolError` in this same
        // file already carries its 503 the same way.
        503,
      )
    }

    try {
      const result = await this.getUserStorageUsage.execute({ userUuid: locals.user.uuid })
      if (result.isFailed()) {
        return this.json({ error: { message: result.getError() } }, HttpStatusCode.BadRequest)
      }

      const usage = result.getValue()

      return this.json({
        itemBytesUsed: usage.sizedBytes,
        itemsMeasured: usage.sizedItems,
        itemsUnmeasured: usage.unsizedItems,
        ...(usage.components
          ? {
              totalBytesUsed: usage.totalBytesUsed,
              complete: usage.complete,
              measuredAt: usage.measuredAt,
              components: usage.components,
            }
          : {}),
      })
    } catch (error) {
      this.logger.error('Storage usage lookup failed.', {
        ...safeErrorLogMetadata(error),
        userId: locals.user?.uuid,
      })

      return this.json({ error: { message: 'Storage usage could not be read.' } }, HttpStatusCode.InternalServerError)
    }
  }

  /**
   * Standard Red Notes: the stored item bytes of the accounts an ADMINISTRATOR
   * names — the one surface on this server that reports about somebody else.
   *
   * *** WHAT WAS BROKEN, MEASURED. *** An account's stored bytes are its synced
   * ITEM payload plus its uploaded FILES, and for most accounts the notes are the
   * larger half. The file half is published per user by auth's admin endpoints and
   * is correct. The item half was published by `getStorageUsage` above and by
   * nothing else, and that route takes its subject from `response.locals` — so an
   * administrator asking about three accounts holding 3 MB, 7 MB and 11 MB of
   * notes was answered 3 MB, 3 MB and 3 MB: their OWN figure, three times. A
   * per-account space report existed for the signed-in operator alone.
   *
   * *** THE GATE IS IN THIS METHOD AND NOT IN MIDDLEWARE, ON PURPOSE. *** On the
   * single-container topology the api-gateway invokes this handler through the
   * controller container, which does not run Express middleware — a guard that
   * lived only in a middleware would be absent on the deployment this project
   * ships by default, and this repo has shipped exactly that gap before. The roles
   * are the verified cross-service token's, the same ones auth's own admin
   * controller gates on, and an absent `roles` FAILS CLOSED.
   *
   * *** THE SUBJECTS COME FROM THE BODY AND THE ANSWER NAMES THEM. *** Each entry
   * carries the uuid it measures (see `UserItemStorageUsage`) so a report cannot
   * print a figure beside an account it does not belong to without the client
   * being able to notice — which is precisely what nothing could do before.
   */
  async getStorageUsageForUsers(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals
    const roles = locals.roles ?? []
    if (!roles.some((role) => role.name === RoleName.NAMES.AdminUser)) {
      return this.json({ error: { message: 'Admin role required.' } }, HttpStatusCode.Forbidden)
    }

    if (this.getUsersStorageUsage === undefined) {
      // 503 as a literal for the same reason as `getStorageUsage` above: the
      // pinned @standardnotes/responses carries no ServiceUnavailable member.
      return this.json({ error: { message: 'Storage usage is not available on this server.' } }, 503)
    }

    const userUuids = (request.body as { userUuids?: unknown } | undefined)?.userUuids
    if (!Array.isArray(userUuids) || userUuids.some((candidate) => typeof candidate !== 'string')) {
      return this.json({ error: { message: 'userUuids must be an array of user uuids.' } }, HttpStatusCode.BadRequest)
    }
    if (userUuids.length > ADMIN_STORAGE_USAGE_MAX_USERS) {
      return this.json(
        { error: { message: `userUuids may name at most ${ADMIN_STORAGE_USAGE_MAX_USERS} users.` } },
        HttpStatusCode.BadRequest,
      )
    }

    try {
      const result = await this.getUsersStorageUsage.execute({ userUuids: userUuids as string[] })
      if (result.isFailed()) {
        return this.json({ error: { message: result.getError() } }, HttpStatusCode.BadRequest)
      }

      return this.json({
        usages: result.getValue().map((usage) => ({
          userUuid: usage.userUuid,
          itemBytesUsed: usage.sizedBytes,
          itemsMeasured: usage.sizedItems,
          itemsUnmeasured: usage.unsizedItems,
        })),
      })
    } catch (error) {
      this.logger.error('Admin storage usage lookup failed.', {
        ...safeErrorLogMetadata(error),
        userId: locals.user?.uuid,
      })

      return this.json({ error: { message: 'Storage usage could not be read.' } }, HttpStatusCode.InternalServerError)
    }
  }

  async getSingleItem(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    const result = await this.getItem.execute({
      userUuid: locals.user.uuid,
      itemUuid: request.params.uuid as string,
    })

    if (result.isFailed()) {
      return this.json(
        {
          error: { message: 'Item not found' },
        },
        404,
      )
    }

    return this.json({ item: this.itemHttpMapper.toProjection(result.getValue()) })
  }

  private resolveSyncCommandMetadata(request: Request): SyncCommandMetadata | SyncCommandProtocolError | undefined {
    try {
      const headerId = this.singleHeader(request.headers['x-sync-command-id'], 'id')
      const headerDigest = this.singleHeader(request.headers['x-sync-command-digest'], 'digest')
      const body = request.body as Record<string, unknown>
      const command =
        body.command && typeof body.command === 'object' ? (body.command as Record<string, unknown>) : undefined
      const bodyId = typeof command?.id === 'string' ? command.id : undefined
      const bodyDigest = typeof command?.digest === 'string' ? command.digest : undefined
      const hasHeaders = headerId !== undefined || headerDigest !== undefined
      const hasBody = command !== undefined

      if (!hasHeaders && !hasBody) {
        return undefined
      }
      if ((hasHeaders && (!headerId || !headerDigest)) || (hasBody && (!bodyId || !bodyDigest))) {
        return new SyncCommandProtocolError(
          'invalid_sync_command_metadata',
          'Sync command id and digest must be supplied together.',
        )
      }
      if (hasHeaders && hasBody && (headerId !== bodyId || headerDigest?.toLowerCase() !== bodyDigest?.toLowerCase())) {
        return new SyncCommandProtocolError(
          'invalid_sync_command_metadata',
          'Sync command headers and body metadata disagree.',
        )
      }

      return { id: (headerId ?? bodyId) as string, digest: (headerDigest ?? bodyDigest) as string }
    } catch (error) {
      return error instanceof SyncCommandProtocolError
        ? error
        : new SyncCommandProtocolError('invalid_sync_command_metadata', 'Sync command metadata is invalid.')
    }
  }

  private async trafficAbuseError(locals: ResponseLocals): Promise<SyncCommandProtocolError | undefined> {
    const checks = [
      {
        metricToCheck: Metric.NAMES.ItemOperation,
        threshold: locals.isFreeUser ? this.freeUsersItemOperationsAbuseThreshold : this.itemOperationsAbuseThreshold,
        timeframeLengthInMinutes: this.itemOperationsAbuseTimeframeLengthInMinutes,
      },
      {
        metricToCheck: Metric.NAMES.ContentSizeUtilized,
        threshold: locals.isFreeUser ? this.freeUsersPayloadSizeAbuseThreshold : this.payloadSizeAbuseThreshold,
        timeframeLengthInMinutes: this.payloadSizeAbuseTimeframeLengthInMinutes,
      },
    ]

    for (const check of checks) {
      const result = await this.checkForTrafficAbuse.execute({
        ...check,
        userUuid: locals.user.uuid,
      })
      if (!result.isFailed()) {
        continue
      }

      this.logger.warn('Operation failed.', {
        ...safeErrorLogMetadata(result.getError()),
        userId: locals.user.uuid,
      })
      if (this.strictAbuseProtection) {
        return new SyncCommandProtocolError(
          'sync_command_rate_limited',
          'You have exceeded the maximum bandwidth allotted to your account in a 5-minute period. Please wait to try again, or upgrade your account for increased limits.',
          429,
        )
      }
    }

    return undefined
  }

  private singleHeader(value: string | string[] | undefined, name: string): string | undefined {
    if (Array.isArray(value)) {
      if (value.length !== 1) {
        throw new SyncCommandProtocolError(
          'invalid_sync_command_metadata',
          `Sync command ${name} header must have exactly one value.`,
        )
      }
      return value[0]
    }

    return value
  }

  private logicalSyncPayload(body: Record<string, unknown>): Record<string, unknown> {
    const {
      command: _command,
      collaboration_save_fence_device_id: _device,
      collaboration_save_fence_timestamp: _timestamp,
      collaboration_save_fence_signature: _signature,
      ...payload
    } = body
    return payload
  }

  private syncCommandError(response: Response, error: SyncCommandProtocolError): results.JsonResult {
    if (error.code === 'sync_command_pending') {
      response.setHeader('Retry-After', '1')
    }

    return this.json(
      {
        error: {
          code: error.code,
          ...(error.code === 'collaboration_save_fence_lost' && error.itemUuid ? { item_uuid: error.itemUuid } : {}),
          message: error.message,
          retryable: error.code === 'sync_command_pending' || error.code === 'sync_command_execution_failed',
        },
      },
      error.httpStatus,
    )
  }
}
