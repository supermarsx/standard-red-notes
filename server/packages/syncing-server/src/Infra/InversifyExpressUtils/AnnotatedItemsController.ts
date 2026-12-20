import { Request, Response } from 'express'
import { inject } from 'inversify'
import { controller, httpGet, httpPost, results } from 'inversify-express-utils'

import TYPES from '../../Bootstrap/Types'
import { Item } from '../../Domain/Item/Item'
import { SyncResponseFactoryResolverInterface } from '../../Domain/Item/SyncResponse/SyncResponseFactoryResolverInterface'
import { CheckIntegrity } from '../../Domain/UseCase/Syncing/CheckIntegrity/CheckIntegrity'
import { GetItem } from '../../Domain/UseCase/Syncing/GetItem/GetItem'
import { AuthorizeCollaborationAccess } from '../../Domain/UseCase/Syncing/AuthorizeCollaborationAccess/AuthorizeCollaborationAccess'
import { SyncItems } from '../../Domain/UseCase/Syncing/SyncItems/SyncItems'
import { BaseItemsController } from './Base/BaseItemsController'
import { MapperInterface } from '@standardrednotes/domain-core'
import { ItemHttpRepresentation } from '../../Mapping/Http/ItemHttpRepresentation'
import { CheckForTrafficAbuse } from '../../Domain/UseCase/Syncing/CheckForTrafficAbuse/CheckForTrafficAbuse'
import { Logger } from 'winston'
import { ExecuteSyncCommand } from '../../Domain/SyncCommand/ExecuteSyncCommand'
import { GetSyncCommandStatus } from '../../Domain/SyncCommand/GetSyncCommandStatus'
import { GetUserStorageUsage } from '../../Domain/UseCase/Syncing/GetUserStorageUsage/GetUserStorageUsage'
import { GetUsersStorageUsage } from '../../Domain/UseCase/Syncing/GetUsersStorageUsage/GetUsersStorageUsage'
import { SQLCollaborationSaveFence } from '../TypeORM/SQLCollaborationSaveFence'

@controller('/items', TYPES.Sync_AuthMiddleware)
export class AnnotatedItemsController extends BaseItemsController {
  constructor(
    @inject(TYPES.Sync_CheckForTrafficAbuse) override checkForTrafficAbuse: CheckForTrafficAbuse,
    @inject(TYPES.Sync_SyncItems) override syncItems: SyncItems,
    @inject(TYPES.Sync_CheckIntegrity) override checkIntegrity: CheckIntegrity,
    @inject(TYPES.Sync_GetItem) override getItem: GetItem,
    @inject(TYPES.Sync_ItemHttpMapper) override itemHttpMapper: MapperInterface<Item, ItemHttpRepresentation>,
    @inject(TYPES.Sync_SyncResponseFactoryResolver)
    override syncResponseFactoryResolver: SyncResponseFactoryResolverInterface,
    @inject(TYPES.Sync_Logger) override logger: Logger,
    @inject(TYPES.Sync_STRICT_ABUSE_PROTECTION) override strictAbuseProtection: boolean,
    @inject(TYPES.Sync_ITEM_OPERATIONS_ABUSE_TIMEFRAME_LENGTH_IN_MINUTES)
    override itemOperationsAbuseTimeframeLengthInMinutes: number,
    @inject(TYPES.Sync_ITEM_OPERATIONS_ABUSE_THRESHOLD) override itemOperationsAbuseThreshold: number,
    @inject(TYPES.Sync_FREE_USERS_ITEM_OPERATIONS_ABUSE_THRESHOLD)
    override freeUsersItemOperationsAbuseThreshold: number,
    @inject(TYPES.Sync_UPLOAD_BANDWIDTH_ABUSE_THRESHOLD) override payloadSizeAbuseThreshold: number,
    @inject(TYPES.Sync_FREE_USERS_UPLOAD_BANDWIDTH_ABUSE_THRESHOLD) override freeUsersPayloadSizeAbuseThreshold: number,
    @inject(TYPES.Sync_UPLOAD_BANDWIDTH_ABUSE_TIMEFRAME_LENGTH_IN_MINUTES)
    override payloadSizeAbuseTimeframeLengthInMinutes: number,
    @inject(TYPES.Sync_AuthorizeCollaborationAccess)
    override authorizeCollaborationAccess: AuthorizeCollaborationAccess,
    @inject(TYPES.Sync_ExecuteSyncCommand) override executeSyncCommand: ExecuteSyncCommand,
    @inject(TYPES.Sync_GetSyncCommandStatus) override getSyncCommandStatusUseCase: GetSyncCommandStatus,
    @inject(TYPES.Sync_GetUserStorageUsage) override getUserStorageUsage: GetUserStorageUsage,
    @inject(TYPES.Sync_GetUsersStorageUsage) override getUsersStorageUsage: GetUsersStorageUsage,
    @inject(SQLCollaborationSaveFence) override collaborationSaveFence: SQLCollaborationSaveFence,
  ) {
    super(
      checkForTrafficAbuse,
      syncItems,
      checkIntegrity,
      getItem,
      itemHttpMapper,
      syncResponseFactoryResolver,
      logger,
      strictAbuseProtection,
      itemOperationsAbuseTimeframeLengthInMinutes,
      itemOperationsAbuseThreshold,
      freeUsersItemOperationsAbuseThreshold,
      payloadSizeAbuseThreshold,
      freeUsersPayloadSizeAbuseThreshold,
      payloadSizeAbuseTimeframeLengthInMinutes,
      undefined,
      authorizeCollaborationAccess,
      executeSyncCommand,
      getSyncCommandStatusUseCase,
      getUserStorageUsage,
      getUsersStorageUsage,
      collaborationSaveFence,
    )
  }

  @httpPost('/sync')
  override async sync(request: Request, response: Response): Promise<results.JsonResult> {
    return super.sync(request, response)
  }

  @httpPost('/check-integrity')
  override async checkItemsIntegrity(request: Request, response: Response): Promise<results.JsonResult> {
    return super.checkItemsIntegrity(request, response)
  }

  @httpGet('/sync-command/:commandId')
  override async getSyncCommandStatus(request: Request, response: Response): Promise<results.JsonResult> {
    return super.getSyncCommandStatus(request, response)
  }

  // Standard Red Notes: DECLARED BEFORE `/:uuid`. inversify-express-utils
  // registers routes in decorator order, so a bare `/:uuid` above this line would
  // swallow `/storage-usage` as an item uuid and answer 404 "Item not found" —
  // which is exactly what the Space block would then report as an unreadable
  // server. `/sync-command/:commandId` sits above `/:uuid` for the same reason.
  @httpGet('/storage-usage/:userUuid')
  override async getAccountStorageUsage(request: Request, response: Response): Promise<results.JsonResult> {
    return super.getAccountStorageUsage(request, response)
  }

  @httpGet('/storage-usage')
  override async getStorageUsage(request: Request, response: Response): Promise<results.JsonResult> {
    return super.getStorageUsage(request, response)
  }

  // Standard Red Notes: the ADMIN per-account read. A POST because it names a
  // page of accounts in its body — the caller is a report over a page of the admin
  // users list, and one request per row would be an N+1 over up to 1500 users.
  //
  // The path has THREE segments, so it cannot be swallowed by the two-segment
  // `/:uuid` below however the decorators are ordered; it sits beside the
  // self-scoped read it is the administrative counterpart of so the two are
  // maintained together. The admin role is enforced inside the handler, not here,
  // because the single-container topology reaches it without Express middleware.
  @httpPost('/storage-usage/by-user')
  override async getStorageUsageForUsers(request: Request, response: Response): Promise<results.JsonResult> {
    return super.getStorageUsageForUsers(request, response)
  }

  @httpGet('/:uuid')
  override async getSingleItem(request: Request, response: Response): Promise<results.JsonResult> {
    return super.getSingleItem(request, response)
  }

  // Standard Red Notes: realtime-collaboration access check (write-capable owner
  // or shared-vault editor). Authenticated by Sync_AuthMiddleware (the user's
  // cross-service token), consumed by the api-gateway to mint a room capability.
  @httpPost('/collaboration-authorization')
  override async authorizeCollaboration(request: Request, response: Response): Promise<results.JsonResult> {
    return super.authorizeCollaboration(request, response)
  }
}
