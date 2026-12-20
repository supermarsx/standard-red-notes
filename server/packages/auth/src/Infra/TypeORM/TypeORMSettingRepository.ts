import { authGenerationManager } from '../../Domain/Session/AuthSessionGenerationService'
import { Repository } from 'typeorm'

import { Setting } from '../../Domain/Setting/Setting'
import { SettingRepositoryInterface } from '../../Domain/Setting/SettingRepositoryInterface'
import { DeleteSettingDto } from '../../Domain/UseCase/DeleteSetting/DeleteSettingDto'
import { readAuthFromPrimary } from './AuthTypeORMTransactionCoordinator'
import { TypeORMSetting } from './TypeORMSetting'
import { MapperInterface, SettingName } from '@standardrednotes/domain-core'

export class TypeORMSettingRepository implements SettingRepositoryInterface {
  constructor(
    private baseRepository: Repository<TypeORMSetting>,
    private mapper: MapperInterface<Setting, TypeORMSetting>,
  ) {}

  private get ormRepository(): Repository<TypeORMSetting> {
    return authGenerationManager()?.getRepository(TypeORMSetting) ?? this.baseRepository
  }

  async countAllByNameAndValue(dto: { name: SettingName; value: string }): Promise<number> {
    return this.ormRepository
      .createQueryBuilder()
      .where('name = :name AND value = :value', {
        name: dto.name.value,
        value: dto.value,
      })
      .getCount()
  }

  async countAllByName(name: SettingName): Promise<number> {
    return this.ormRepository.createQueryBuilder().where('name = :name', { name: name.value }).getCount()
  }

  // Standard Red Notes: count settings with the given name+value that are owned by
  // a user holding the given role. Joins settings -> user_roles -> roles so only
  // rows belonging to (e.g.) an ADMIN_USER are counted. Column names are used raw
  // in the join/where fragments because user_roles and roles are not TypeORM
  // relations of TypeORMSetting.
  async countAllByNameAndValueOwnedByRole(dto: {
    name: SettingName
    value: string
    roleName: string
  }): Promise<number> {
    const repository = this.ormRepository
    return readAuthFromPrimary(repository, (runner) =>
      repository
        .createQueryBuilder('setting', runner)
        .innerJoin('user_roles', 'user_role', 'user_role.user_uuid = setting.user_uuid')
        .innerJoin('roles', 'role', 'role.uuid = user_role.role_uuid')
        .where('setting.name = :name AND setting.value = :value AND role.name = :roleName', {
          name: dto.name.value,
          value: dto.value,
          roleName: dto.roleName,
        })
        .getCount(),
    )
  }

  async findAllByNameAndValue(dto: {
    name: SettingName
    value: string
    offset: number
    limit: number
  }): Promise<Setting[]> {
    const persistence = await this.ormRepository
      .createQueryBuilder()
      .where('name = :name AND value = :value', {
        name: dto.name.value,
        value: dto.value,
      })
      .orderBy('created_at', 'ASC')
      .take(dto.limit)
      .skip(dto.offset)
      .getMany()

    return persistence.map((p) => this.mapper.toDomain(p))
  }

  async findAllByName(dto: { name: SettingName; offset: number; limit: number }): Promise<Setting[]> {
    const persistence = await this.ormRepository
      .createQueryBuilder()
      .where('name = :name', { name: dto.name.value })
      .orderBy('created_at', 'ASC')
      .take(dto.limit)
      .skip(dto.offset)
      .getMany()

    return persistence.map((entry) => this.mapper.toDomain(entry))
  }

  async insert(setting: Setting): Promise<void> {
    const persistence = this.mapper.toProjection(setting)

    await this.ormRepository.insert(persistence)
  }

  async update(setting: Setting): Promise<void> {
    const persistence = this.mapper.toProjection(setting)

    await this.ormRepository.update(persistence.uuid, persistence)
  }

  async findOneByUuidAndNames(uuid: string, names: SettingName[]): Promise<Setting | null> {
    const nameValues = names.map((name) => name.value)
    const persistence = await this.ormRepository
      .createQueryBuilder('setting')
      .where('setting.uuid = :uuid AND setting.name IN (:...names)', {
        names: nameValues,
        uuid,
      })
      .getOne()

    if (persistence === null) {
      return null
    }

    return this.mapper.toDomain(persistence)
  }

  async findOneByUuid(uuid: string): Promise<Setting | null> {
    const persistence = await this.ormRepository
      .createQueryBuilder('setting')
      .where('setting.uuid = :uuid', {
        uuid,
      })
      .getOne()

    if (persistence === null) {
      return null
    }

    return this.mapper.toDomain(persistence)
  }

  async findOneByNameAndUserUuid(name: string, userUuid: string): Promise<Setting | null> {
    const persistence = await this.ormRepository
      .createQueryBuilder('setting')
      .where('setting.name = :name AND setting.user_uuid = :user_uuid', {
        name,
        user_uuid: userUuid,
      })
      .getOne()

    if (persistence === null) {
      return null
    }

    return this.mapper.toDomain(persistence)
  }

  async findLastByNameAndUserUuid(name: string, userUuid: string): Promise<Setting | null> {
    const settings = await this.ormRepository
      .createQueryBuilder('setting')
      .where('setting.name = :name AND setting.user_uuid = :user_uuid', {
        name,
        user_uuid: userUuid,
      })
      .orderBy('updated_at', 'DESC')
      .limit(1)
      .getMany()

    if (settings.length === 0) {
      return null
    }

    return this.mapper.toDomain(settings.pop() as TypeORMSetting)
  }

  async findLatestByNamesAndUserUuid(names: readonly string[], userUuid: string): Promise<Setting[]> {
    if (names.length === 0) {
      return []
    }
    // One indexed top-one lookup per name, in one round trip. Historical
    // duplicate settings never increase the number of rows returned.
    const params: Record<string, string> = { userUuid }
    const latestIds = names.map((name, index) => {
      const param = `name${index}`
      params[param] = name
      return `SELECT :${param} AS feature_name, (
        SELECT uuid FROM settings WHERE name = :${param} AND user_uuid = :userUuid ORDER BY updated_at DESC LIMIT 1
      ) AS setting_id`
    })
    const repo = this.ormRepository
    return readAuthFromPrimary(repo, async (runner) => {
      const { raw, entities } = await repo
        .createQueryBuilder('setting', runner)
        .innerJoin(`(${latestIds.join(' UNION ALL ')})`, 'requested', 'setting.uuid = requested.setting_id', params)
        .addSelect('requested.feature_name', 'feature_name')
        .getRawAndEntities<{ setting_uuid: string; feature_name: string }>()
      // The database collation can match a legacy spelling. Attribute the value
      // to the requested flag just as an individual lookup by that name would.
      const requestedNames = new Map(raw.map((row) => [row.setting_uuid, row.feature_name]))
      return entities.map((row) => this.mapper.toDomain({ ...row, name: requestedNames.get(row.uuid)! }))
    })
  }

  async findAllByUserUuid(userUuid: string): Promise<Setting[]> {
    const persistence = await this.ormRepository
      .createQueryBuilder('setting')
      .where('setting.user_uuid = :user_uuid', {
        user_uuid: userUuid,
      })
      .getMany()

    return persistence.map((p) => this.mapper.toDomain(p))
  }

  async deleteByUserUuid({ settingName, userUuid }: DeleteSettingDto): Promise<void> {
    await this.ormRepository
      .createQueryBuilder()
      .delete()
      .where('name = :name AND user_uuid = :user_uuid', {
        user_uuid: userUuid,
        name: settingName,
      })
      .execute()
  }
}
