import { Repository } from 'typeorm'
import { readFromPrimary } from './readFromPrimary'
import { MapperInterface, NotificationType, Uuid } from '@standardrednotes/domain-core'

import { NotificationRepositoryInterface } from '../../Domain/Notifications/NotificationRepositoryInterface'
import { TypeORMNotification } from './TypeORMNotification'
import { Notification } from '../../Domain/Notifications/Notification'

export class TypeORMNotificationRepository implements NotificationRepositoryInterface {
  constructor(
    private ormRepository: Repository<TypeORMNotification>,
    private mapper: MapperInterface<Notification, TypeORMNotification>,
  ) {}

  async findByUserUuidAndType(userUuid: Uuid, type: NotificationType): Promise<Notification[]> {
    const persistence = await this.ormRepository
      .createQueryBuilder('notification')
      .where('notification.user_uuid = :userUuid', {
        userUuid: userUuid.value,
      })
      .andWhere('notification.type = :type', {
        type: type.value,
      })
      .getMany()

    return persistence.map((p) => this.mapper.toDomain(p))
  }

  async remove(notification: Notification): Promise<void> {
    await this.ormRepository.remove(this.mapper.toProjection(notification))
  }

  async save(sharedVault: Notification): Promise<void> {
    const persistence = this.mapper.toProjection(sharedVault)

    await this.ormRepository.save(persistence)
  }

  async findByUserUuidUpdatedAfter(uuid: Uuid, updatedAtTimestamp: number): Promise<Notification[]> {
    return this.findByUserUuid(uuid, updatedAtTimestamp)
  }

  async findByUserUuid(uuid: Uuid, updatedAtTimestamp?: number): Promise<Notification[]> {
    const persistence = await readFromPrimary(this.ormRepository, (runner) => {
      const query = this.ormRepository
        .createQueryBuilder('notification', runner)
        .where('notification.user_uuid = :userUuid', { userUuid: uuid.value })
      if (updatedAtTimestamp !== undefined) {
        query.andWhere('notification.updated_at_timestamp > :updatedAtTimestamp', { updatedAtTimestamp })
      }
      return query.getMany()
    })

    return persistence.map((p) => this.mapper.toDomain(p))
  }
}
